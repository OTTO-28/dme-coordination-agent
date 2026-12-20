/**
 * Brings finished Vapi calls into the case.
 *
 * Pull, not push: the page polls while a live call is in progress, and the
 * webhook (when deployed) triggers the same function. Either way the result
 * is read from Vapi with the private key, never taken from the browser, and
 * engine.completeCall ignores a call that is already complete, so running
 * this twice is harmless.
 */
import { and, eq, inArray } from "drizzle-orm";
import type { CaseState, Party } from "@/core/types";
import type { Engine } from "@/engine/engine";
import type { CallOutcome } from "@/engine/ports";
import { calls } from "@/engine/schema";
import type { VapiApi, VapiCall } from "./api";

type CallRow = typeof calls.$inferSelect;

const DONE = new Set(["passed", "failed", "canceled"]);

/**
 * Wall-clock limits on a live call. The case clock waits while a call is
 * live, so a call that never ends (a stuck simulation, a browser tab closed
 * mid-ring) would lock the case until someone reset it.
 */
export const LIMITS = { voiceMs: 10 * 60_000, ringMs: 5 * 60_000, browserMs: 12 * 60_000 };

/** Vapi labels the speakers "AI" and "User"; the rest of the system says "Agent" and the party's name. */
export function relabel(transcript: string, who: string): string {
  return transcript
    .trim()
    .split("\n")
    .map((l) => l.replace(/^AI:\s*/, "Agent: ").replace(/^User:\s*/, `${who}: `))
    .join("\n");
}

function speaker(state: CaseState, party: Party): string {
  if (party.kind === "supplier") return state.suppliers[party.id]?.name ?? "Supplier";
  if (party.kind === "pcp") return state.intake.pcp.practice;
  return state.intake.patient.name.split(" ")[0];
}

export async function syncLiveCalls(engine: Engine, api: VapiApi, assistantId: string): Promise<number> {
  const live = await engine.db
    .select()
    .from(calls)
    .where(and(eq(calls.status, "in_progress"), inArray(calls.provider, ["vapi-voice", "vapi-web"])));
  let completed = 0;
  for (const call of live) {
    let outcome: CallOutcome | null;
    try {
      outcome = (call.provider === "vapi-voice" ? await voiceOutcome(api, call) : await webOutcome(api, call, assistantId)) ?? timedOut(call);
    } catch (err) {
      // One call we cannot read must not stop the others from completing. It still times out.
      console.error(`[calls] ${call.id}:`, err instanceof Error ? err.message : err);
      outcome = timedOut(call);
    }
    if (!outcome) continue;
    const state = await engine.loadState(call.caseId);
    outcome.transcript = outcome.transcript ? relabel(outcome.transcript, speaker(state, call.party)) : outcome.transcript;
    await engine.completeCall(call.id, outcome);
    completed++;
  }
  return completed;
}

function timedOut(call: CallRow, now = Date.now()): CallOutcome | null {
  const age = now - call.placedAt.getTime();
  const ringing = call.provider === "vapi-web" && call.providerCallId?.startsWith("pending:");
  if (ringing) return age > LIMITS.ringMs ? { disposition: "no_answer", transcript: "(rang out, no answer)" } : null;
  const limit = call.provider === "vapi-voice" ? LIMITS.voiceMs : LIMITS.browserMs;
  return age > limit ? { disposition: "failed", transcript: "(the call did not finish in time and was abandoned)" } : null;
}

async function voiceOutcome(api: VapiApi, call: CallRow): Promise<CallOutcome | null> {
  if (!call.providerCallId) return null;
  const [item] = await api.simulationItems(call.providerCallId);
  if (!item || !DONE.has(item.status)) return null;
  const transcript = item.metadata?.call?.transcript?.trim() ?? "";
  return {
    disposition: transcript ? "answered" : "failed",
    transcript: transcript || `(the voice call did not connect: ${item.failureReason ?? item.status})`,
    recordingUrl: item.callId ? `vapi:${item.callId}` : undefined,
    checks: (item.results?.evaluations ?? []).map((e) => ({ name: e.name, passed: e.passed })),
  };
}

async function webOutcome(api: VapiApi, call: CallRow, assistantId: string): Promise<CallOutcome | null> {
  const id = call.providerCallId;
  if (!id || id.startsWith("pending:")) return null; // still ringing in the browser
  const vc: VapiCall = await api.getCall(id);
  if (vc.assistantId !== assistantId) throw new Error(`Vapi call ${id} does not belong to ${call.id}: another assistant made it`);
  // Vapi fills in the call's variables only when it ends, so there is nothing to check before then.
  if (vc.status !== "ended") return null;
  // Only accept a call started for this exact call.
  if (vc.artifact?.variableValues?.callId !== call.id) throw new Error(`Vapi call ${id} does not belong to ${call.id}`);
  const transcript = vc.artifact?.transcript?.trim() ?? "";
  return {
    disposition: transcript ? "answered" : "no_answer",
    transcript: transcript || `(no conversation: ${vc.endedReason ?? "ended"})`,
    recordingUrl: `vapi:${vc.id}`,
  };
}

/** The browser started the Vapi call for a ringing call: remember which one it is. */
export async function linkBrowserCall(engine: Engine, callId: string, vapiCallId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(vapiCallId)) throw new Error("Not a Vapi call id");
  const [row] = await engine.db
    .update(calls)
    .set({ providerCallId: vapiCallId })
    .where(and(eq(calls.id, callId), eq(calls.provider, "vapi-web"), eq(calls.providerCallId, `pending:${callId}`)))
    .returning({ id: calls.id });
  if (!row) throw new Error("That call is not waiting to be answered");
}

/** Nobody answered the browser call: it rang out. */
export async function declineBrowserCall(engine: Engine, callId: string) {
  const [row] = await engine.db
    .select()
    .from(calls)
    .where(and(eq(calls.id, callId), eq(calls.provider, "vapi-web"), eq(calls.status, "in_progress")));
  if (!row || !row.providerCallId?.startsWith("pending:")) throw new Error("That call is not ringing");
  await engine.completeCall(callId, { disposition: "no_answer", transcript: "(rang out, no answer)" });
}
