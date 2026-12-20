/**
 * Configure the saved Vapi coordinator assistant. Safe to run again: it
 * updates the assistant in place.
 *
 *   pnpm vapi:setup
 *
 * Uses VAPI_ASSISTANT_ID if set, otherwise creates the assistant and prints
 * its id to add to .env.local. With PUBLIC_URL set (the deployed app), it
 * also points the end-of-call webhook at PUBLIC_URL/api/vapi/webhook with the
 * shared secret in a header.
 */
import { VapiApi } from "@/adapters/vapi/api";
import { COORDINATOR_NAME, COORDINATOR_PROMPT } from "@/adapters/vapi/prompts";

export function coordinatorConfig(env = process.env): Record<string, unknown> {
  const publicUrl = env.PUBLIC_URL?.trim().replace(/\/$/, "");
  const secret = env.VAPI_WEBHOOK_SECRET?.trim();
  return {
    name: COORDINATOR_NAME,
    model: {
      provider: "openai",
      model: "gpt-4.1",
      temperature: 0.3,
      messages: [{ role: "system", content: COORDINATOR_PROMPT }],
    },
    voice: { provider: "vapi", voiceId: "Elliot" },
    transcriber: { provider: "deepgram", model: "nova-3", language: "en" },
    // The person called answers first ("Northside CarePlus, Priya speaking").
    firstMessageMode: "assistant-waits-for-user",
    // Vapi's default is 0.4 s. People pause mid-answer on the phone (a 72-year-old patient more so);
    // a longer wait stops the agent talking over them or hanging up on a half-finished sentence.
    startSpeakingPlan: { waitSeconds: 0.8 },
    endCallFunctionEnabled: true,
    maxDurationSeconds: 420,
    silenceTimeoutSeconds: 45,
    ...(publicUrl && secret
      ? {
          server: { url: `${publicUrl}/api/vapi/webhook`, headers: { "x-dme-secret": secret }, timeoutSeconds: 20 },
          serverMessages: ["end-of-call-report"],
        }
      : {}),
  };
}

async function main() {
  const key = process.env.VAPI_PRIVATE_KEY?.trim();
  if (!key) throw new Error("Set VAPI_PRIVATE_KEY in .env.local");
  const api = new VapiApi(key);
  const config = coordinatorConfig();
  const id = process.env.VAPI_ASSISTANT_ID?.trim();
  if (id) {
    await api.updateAssistant(id, config);
    console.log(`Updated assistant ${id} (${COORDINATOR_NAME}).`);
  } else {
    const created = await api.createAssistant(config);
    console.log(`Created assistant ${created.id}. Add to .env.local:\nVAPI_ASSISTANT_ID=${created.id}`);
  }
  console.log(config.server ? `Webhook: ${(config.server as { url: string }).url}` : "No webhook (PUBLIC_URL not set): live calls are completed by polling.");
}

if (require.main === module)
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
