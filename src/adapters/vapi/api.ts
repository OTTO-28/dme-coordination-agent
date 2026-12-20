/**
 * The few Vapi REST calls we use. Server only: it holds the private key.
 * Shapes are the ones observed in the 2026-12-19 spike (see
 * docs/research/vapi-voice-options.md), typed only as far as we read them.
 */
const BASE = "https://api.vapi.ai";

export interface VapiCall {
  id: string;
  type?: string;
  status?: string;
  endedReason?: string;
  assistantId?: string;
  cost?: number;
  artifact?: {
    transcript?: string;
    variableValues?: Record<string, unknown>;
    presignedMonoUrl?: string;
    presignedUrlsExpiresAt?: string;
  };
}

export interface SimulationRunItem {
  id: string;
  status: "queued" | "running" | "evaluating" | "passed" | "failed" | "canceled";
  callId?: string;
  failureReason?: string | null;
  metadata?: { call?: { transcript?: string; recordingUrl?: string } };
  results?: { passed?: boolean; evaluations?: { name: string; passed: boolean; extractedValue?: unknown }[] };
}

export class VapiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export class VapiApi {
  constructor(
    private readonly key: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {
    if (!key) throw new Error("VAPI_PRIVATE_KEY is not set");
  }

  private async req<T>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<T> {
    const res = await this.fetchImpl(`${BASE}${path}`, {
      method,
      headers: { authorization: `Bearer ${this.key}`, "content-type": "application/json", ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
    const text = await res.text();
    if (!res.ok) throw new VapiError(`Vapi ${method} ${path.split("?")[0]}: ${res.status} ${text.slice(0, 300)}`, res.status);
    return (text ? JSON.parse(text) : undefined) as T;
  }

  getAssistant(id: string) {
    return this.req<Record<string, unknown>>("GET", `/assistant/${id}`);
  }

  updateAssistant(id: string, patch: Record<string, unknown>) {
    return this.req<Record<string, unknown>>("PATCH", `/assistant/${id}`, patch);
  }

  createAssistant(body: Record<string, unknown>) {
    return this.req<{ id: string }>("POST", "/assistant", body);
  }

  /** Starts a voice simulation. The idempotency key stops a retry from starting (and billing) a second run. */
  startSimulation(body: Record<string, unknown>, idempotencyKey: string) {
    return this.req<{ id: string; simulationRunItemIds?: string[] }>("POST", "/eval/simulation/run", body, { "idempotency-key": idempotencyKey });
  }

  async simulationItems(runId: string): Promise<SimulationRunItem[]> {
    const r = await this.req<{ results?: SimulationRunItem[] } | SimulationRunItem[]>("GET", `/eval/simulation/run/${runId}/item?limit=10`);
    return Array.isArray(r) ? r : (r.results ?? []);
  }

  getCall(id: string) {
    return this.req<VapiCall>("GET", `/call/${id}`);
  }
}
