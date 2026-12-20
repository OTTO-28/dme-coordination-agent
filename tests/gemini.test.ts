/** The reader's client, with a fake network: how it behaves when the provider pushes back. */
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { GeminiClient, QuotaExhausted } from "@/adapters/gemini/client";

const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const input = { system: "s", parts: [{ text: "t" }], schema: z.object({ ok: z.boolean() }) };

describe("the reading model's client", () => {
  it("does not retry into a daily quota: it fails at once and says when it resets", async () => {
    let calls = 0;
    const client = new GeminiClient("k", "m", (async () => {
      calls++;
      return reply(429, { error: { message: "Generate content requests per day limit exceeded on Free Tier.\nPlease retry in 1h18m46.38s." } });
    }) as unknown as typeof fetch);
    const err = (await client.generate(input).catch((e) => e)) as Error;
    expect(err).toBeInstanceOf(QuotaExhausted);
    expect(err.message).toMatch(/daily quota is used up; it resets in about 79 minutes/);
    expect(calls).toBe(1);
  });

  it("returns the model's JSON on success", async () => {
    const client = new GeminiClient("k", "m", (async () => reply(200, { candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }] })) as unknown as typeof fetch);
    expect(await client.generate(input)).toEqual({ ok: true });
  });
});
