/**
 * Builds the engine the app runs on. The only place that chooses adapters.
 *
 * Reading (transcripts, documents) and wording (patient texts) use Gemini when
 * a key is present, unless LLM_MODE=scripted. Scripted mode returns what the
 * simulated counterparty meant: exact and instant, for tests and fast replays.
 * The engine and the policy cannot tell the difference.
 *
 * Telephony goes through the Vapi switchboard when Vapi is configured; every
 * party is still answered by the script until the switchboard says otherwise.
 */
import { DEFAULT_MODEL, GeminiClient } from "@/adapters/gemini/client";
import { GeminiExtractor } from "@/adapters/gemini/extractor";
import { GeminiWriter } from "@/adapters/gemini/writer";
import { VapiApi } from "@/adapters/vapi/api";
import { VapiTelephony } from "@/adapters/vapi/telephony";
import { getDb } from "@/engine/db.runtime";
import { Engine } from "@/engine/engine";
import type { Ports } from "@/engine/ports";
import { simPorts, TemplateWriter } from "@/sim/ports";

export interface LlmSetup {
  mode: "gemini" | "scripted";
  reader: string;
  writer: string;
}

export function llmSetup(env = process.env): LlmSetup {
  const key = env.GEMINI_API_KEY?.trim();
  if (!key || env.LLM_MODE === "scripted") return { mode: "scripted", reader: "scripted", writer: "template" };
  const reader = env.GEMINI_MODEL?.trim() || DEFAULT_MODEL;
  return { mode: "gemini", reader, writer: env.GEMINI_WRITER_MODEL?.trim() || reader };
}

export function llmPorts(base: Ports, env = process.env): Ports {
  const setup = llmSetup(env);
  if (setup.mode === "scripted") return base;
  const key = env.GEMINI_API_KEY!.trim();
  return {
    ...base,
    extractor: new GeminiExtractor(new GeminiClient(key, setup.reader)),
    writer: new GeminiWriter(new GeminiClient(key, setup.writer), new TemplateWriter()),
  };
}

/** Vapi is used when its private key and the coordinator assistant id are set. */
export function vapiSetup(env = process.env): { api: VapiApi; assistantId: string } | null {
  const key = env.VAPI_PRIVATE_KEY?.trim();
  const assistantId = env.VAPI_ASSISTANT_ID?.trim();
  return key && assistantId ? { api: new VapiApi(key), assistantId } : null;
}

export async function getEngine(): Promise<Engine> {
  const db = await getDb();
  const ports = llmPorts(simPorts(db));
  const vapi = vapiSetup();
  if (vapi) ports.telephony = new VapiTelephony(db, vapi.api, { assistantId: vapi.assistantId });
  return new Engine(db, ports);
}
