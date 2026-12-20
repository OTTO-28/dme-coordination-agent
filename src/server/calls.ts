/**
 * Live calls: completing them from Vapi, and the steps of a call a person
 * answers in the browser. Thin wrappers that add the Vapi configuration.
 */
import { and, eq } from "drizzle-orm";
import { syncLiveCalls, linkBrowserCall, declineBrowserCall } from "@/adapters/vapi/sync";
import { callVariables } from "@/adapters/vapi/telephony";
import { browserCallToken } from "@/adapters/vapi/token";
import type { Engine } from "@/engine/engine";
import { calls } from "@/engine/schema";
import { vapiSetup } from "./engine";

let orgId: string | null = null;

/** Bring in any live call that has finished. Cheap when nothing is live. */
export async function syncCalls(engine: Engine): Promise<number> {
  const vapi = vapiSetup();
  return vapi ? syncLiveCalls(engine, vapi.api, vapi.assistantId) : 0;
}

/** What the browser needs to answer a ringing call: a 15-minute token for our assistant only, and this call's variables. */
export async function browserCallStart(engine: Engine, callId: string) {
  const vapi = vapiSetup();
  if (!vapi) throw new Error("Vapi is not configured");
  const [call] = await engine.db
    .select()
    .from(calls)
    .where(and(eq(calls.id, callId), eq(calls.provider, "vapi-web"), eq(calls.status, "in_progress")));
  if (!call || call.providerCallId !== `pending:${callId}`) throw new Error("That call is not ringing");
  orgId ??= String((await vapi.api.getAssistant(vapi.assistantId)).orgId);
  return {
    token: browserCallToken({
      privateKey: process.env.VAPI_PRIVATE_KEY!.trim(),
      orgId,
      assistantId: vapi.assistantId,
      nowSeconds: Math.floor(Date.now() / 1000),
    }),
    assistantId: vapi.assistantId,
    variableValues: callVariables(call.caseId, { callId: call.id, party: call.party, purpose: call.purpose, brief: call.brief }),
  };
}

export { linkBrowserCall, declineBrowserCall };
