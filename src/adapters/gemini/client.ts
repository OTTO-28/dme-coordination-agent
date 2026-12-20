/**
 * A minimal Gemini client: one structured-output call, no SDK.
 *
 * - Structured output: the response must match a JSON Schema derived from the
 *   Zod schemas in core/facts. The engine parses it again regardless; this only
 *   makes a malformed answer less likely.
 * - One request at a time per process, with retry and backoff, because the
 *   free tier has low per-minute limits and a 429 should slow us, not fail us.
 */
import { z } from "zod";

export const DEFAULT_MODEL = "gemini-3.5-flash-lite";
const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models";
// Sized so the worst case fits inside one web request (see maxDuration on the page):
// 3 tries of at most 40 s with at most 20 s between them. The engine retries the step again later.
const TIMEOUT_MS = 40_000;
const MAX_TRIES = 3;
const MAX_WAIT_MS = 20_000;

export type Part = { text: string } | { inlineData: { mimeType: string; data: string } };

export interface GenerateInput {
  system: string;
  parts: Part[];
  schema: z.ZodType;
}

export class GeminiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

/** Zod's JSON Schema, minus the parts Gemini's schema support does not need. */
export function responseSchema(schema: z.ZodType): unknown {
  const json = z.toJSONSchema(schema, { unrepresentable: "any" }) as Record<string, unknown>;
  delete json.$schema;
  return JSON.parse(JSON.stringify(json), (k, v) => (k === "maximum" && v === Number.MAX_SAFE_INTEGER ? undefined : v));
}

let queue: Promise<unknown> = Promise.resolve();

export class GeminiClient {
  constructor(
    private readonly apiKey: string,
    readonly model: string = DEFAULT_MODEL,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {
    if (!apiKey) throw new Error("GEMINI_API_KEY is not set");
  }

  /** Returns the model's JSON answer, unvalidated. Callers parse it. */
  generate(input: GenerateInput): Promise<unknown> {
    const run = queue.then(() => this.withRetry(input));
    queue = run.catch(() => undefined);
    return run;
  }

  private async withRetry(input: GenerateInput): Promise<unknown> {
    let last: unknown;
    for (let attempt = 1; attempt <= MAX_TRIES; attempt++) {
      try {
        return await this.once(input);
      } catch (err) {
        last = err;
        // A wait longer than we are willing to sleep (a daily quota, typically) will not clear by retrying now.
        if (err instanceof QuotaExhausted) throw err;
        const status = err instanceof GeminiError ? err.status : undefined;
        // 4xx other than rate limiting means the request itself is wrong: retrying will not help.
        if (status && status >= 400 && status < 500 && status !== 429 && status !== 404) throw err;
        if (attempt === MAX_TRIES) break;
        const wait = Math.min(MAX_WAIT_MS, err instanceof RetryAfter ? err.ms : 1000 * 2 ** attempt);
        await new Promise((r) => setTimeout(r, wait + Math.random() * 250));
      }
    }
    throw last;
  }

  private async once(input: GenerateInput): Promise<unknown> {
    const res = await this.fetchImpl(`${ENDPOINT}/${this.model}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": this.apiKey },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: input.system }] },
        contents: [{ role: "user", parts: input.parts }],
        // Temperature stays at the default: Gemini 3 models are tuned for it.
        generationConfig: {
          responseMimeType: "application/json",
          responseJsonSchema: responseSchema(input.schema),
        },
      }),
    });
    const body = await res.text();
    if (!res.ok) {
      const message = safeMessage(body) ?? `HTTP ${res.status}`;
      if (res.status === 429) {
        const wait = retryDelay(body) ?? 15_000;
        if (wait > 2 * MAX_WAIT_MS) throw new QuotaExhausted(wait, /per day/i.test(body));
        throw new RetryAfter(wait, message);
      }
      throw new GeminiError(`Gemini ${res.status}: ${message}`, res.status);
    }
    const data = JSON.parse(body) as {
      candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
      promptFeedback?: { blockReason?: string };
    };
    const candidate = data.candidates?.[0];
    const text = candidate?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
    if (!text) throw new GeminiError(`Gemini returned no text (${candidate?.finishReason ?? data.promptFeedback?.blockReason ?? "no candidate"})`);
    return JSON.parse(text);
  }
}

class RetryAfter extends GeminiError {
  constructor(
    readonly ms: number,
    message: string,
  ) {
    super(`Gemini rate limited: ${message}`, 429);
  }
}

/** The provider says to come back much later: say so plainly, with how long, instead of retrying into it. */
export class QuotaExhausted extends GeminiError {
  constructor(
    readonly ms: number,
    daily: boolean,
  ) {
    const mins = Math.ceil(ms / 60_000);
    const when = mins >= 90 ? `about ${Math.round(mins / 60)} hours` : `about ${mins} minutes`;
    super(`The reading model's ${daily ? "daily " : ""}quota is used up; it resets in ${when}. Until then, set LLM_MODE=scripted or use a key with billing enabled.`, 429);
  }
}

function safeMessage(body: string): string | undefined {
  try {
    return (JSON.parse(body) as { error?: { message?: string } }).error?.message?.slice(0, 300);
  } catch {
    return body.slice(0, 200) || undefined;
  }
}

/** Gemini puts a RetryInfo detail like {"retryDelay": "17s"} in 429 bodies. */
function retryDelay(body: string): number | undefined {
  const m = /"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/.exec(body);
  if (m) return Math.ceil(Number(m[1]) * 1000);
  // Long waits are only written out in the message: "Please retry in 1h18m46.3s."
  const long = /retry in (?:(\d+)h)?(?:(\d+)m)?(?:([\d.]+)s)?/i.exec(body);
  if (!long || !(long[1] || long[2] || long[3])) return undefined;
  return Math.ceil((Number(long[1] ?? 0) * 3600 + Number(long[2] ?? 0) * 60 + Number(long[3] ?? 0)) * 1000);
}
