"use server";
/**
 * Server Actions behind the demo's buttons. Each validates its input, calls
 * one control, and re-renders the page. No auth: this is a demo of one
 * synthetic case (see the writeup's cut list).
 */
import { refresh } from "next/cache";
import { browserCallStart, declineBrowserCall, linkBrowserCall, syncCalls } from "@/server/calls";
import { advance, ClockLocked, isScenario, resetCase, resolveEscalation, setAnswerer, type Step } from "@/server/controls";
import { getEngine } from "@/server/engine";
import type { Answerer } from "@/sim/world";

export type ActionResult = { ok: true; quiet?: boolean } | { ok: false; error: string };

async function guarded(fn: () => Promise<{ quiet?: boolean } | void>): Promise<ActionResult> {
  try {
    const r = await fn();
    refresh();
    return { ok: true, quiet: r ? r.quiet : undefined };
  } catch (err) {
    if (!(err instanceof ClockLocked)) console.error(err);
    return { ok: false, error: err instanceof Error ? err.message : "Something went wrong" };
  }
}

export async function startScenario(scenario: string): Promise<ActionResult> {
  if (!isScenario(scenario)) return { ok: false, error: "Unknown scenario" };
  return guarded(async () => void (await resetCase(await getEngine(), scenario)));
}

const MAX_FORWARD_MINUTES = 14 * 24 * 60;

export async function step(input: Step): Promise<ActionResult> {
  let s: Step;
  if (input?.kind === "next") s = { kind: "next" };
  else if (input?.kind === "quiet") s = { kind: "quiet" };
  else if (input?.kind === "forward" && Number.isInteger(input.minutes) && input.minutes > 0 && input.minutes <= MAX_FORWARD_MINUTES)
    s = { kind: "forward", minutes: input.minutes };
  else return { ok: false, error: "Unknown step" };
  return guarded(async () => advance(await getEngine(), s));
}

export async function answerEscalation(escalationId: string, choice: string): Promise<ActionResult> {
  if (typeof escalationId !== "string" || typeof choice !== "string") return { ok: false, error: "Bad input" };
  return guarded(async () => void (await resolveEscalation(await getEngine(), escalationId, choice)));
}

// ── Live calls ────────────────────────────────────────────────────────────

/** MOCK switchboard: who answers this party's phone from the next call on. */
export async function chooseAnswerer(key: string, answerer: string): Promise<ActionResult> {
  if (typeof key !== "string" || !["script", "ai_voice", "browser"].includes(answerer)) return { ok: false, error: "Bad input" };
  return guarded(async () => setAnswerer(await getEngine(), key, answerer as Answerer));
}

/** Bring in live calls that have finished. The page calls this while a call is live. */
export async function syncLive(): Promise<ActionResult & { completed?: number }> {
  try {
    const completed = await syncCalls(await getEngine());
    if (completed) refresh();
    return { ok: true, completed };
  } catch (err) {
    console.error(err);
    return { ok: false, error: err instanceof Error ? err.message : "Sync failed" };
  }
}

export type AnswerResult =
  | { ok: true; token: string; assistantId: string; variableValues: Record<string, unknown> }
  | { ok: false; error: string };

/** A person answers a ringing call in the browser: a short-lived token and this call's variables. */
export async function answerCall(callId: string): Promise<AnswerResult> {
  if (typeof callId !== "string") return { ok: false, error: "Bad input" };
  try {
    return { ok: true, ...(await browserCallStart(await getEngine(), callId)) };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Could not answer" };
  }
}

export async function linkCall(callId: string, vapiCallId: string): Promise<ActionResult> {
  if (typeof callId !== "string" || typeof vapiCallId !== "string") return { ok: false, error: "Bad input" };
  return guarded(async () => linkBrowserCall(await getEngine(), callId, vapiCallId));
}

export async function declineCall(callId: string): Promise<ActionResult> {
  if (typeof callId !== "string") return { ok: false, error: "Bad input" };
  return guarded(async () => declineBrowserCall(await getEngine(), callId));
}
