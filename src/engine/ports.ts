/**
 * Everything the engine needs from the outside world, as interfaces.
 *
 * Each one has a simulated adapter (src/sim) and, where the demo uses the real
 * thing, a real adapter (src/adapters). The engine cannot tell them apart.
 */
import type {
  CallPurpose,
  CaseEvent,
  CaseState,
  Disposition,
  Iso,
  PacketKind,
  Party,
  SmsKind,
} from "@/core/types";

export interface EffectContext {
  caseId: string;
  now: Iso;
  state: CaseState;
}

export interface Clock {
  now(): Promise<Iso>;
  set(iso: Iso): Promise<void>;
}

// ── Telephony ─────────────────────────────────────────────────────────────

export interface CallRequest {
  callId: string;
  party: Party;
  purpose: CallPurpose;
  attempt: number;
  phone: string;
  /** What the voice agent is told for this call. Built by the policy. */
  brief: Record<string, unknown>;
}

export interface CallOutcome {
  disposition: Disposition;
  transcript: string;
  recordingUrl?: string;
  durationSeconds?: number;
  /** Automated checks the provider ran on the call. */
  checks?: { name: string; passed: boolean }[];
  /** MOCK only: what a scripted counterparty really meant. */
  truth?: unknown;
}

export type CallPlacement =
  | { status: "completed"; outcome: CallOutcome }
  /**
   * A live call. The provider reports the outcome later by webhook. A
   * simulated call takes the same path: it hands back the outcome it will
   * report and when, and the engine delivers it at that time.
   */
  | {
      status: "in_progress";
      providerCallId: string;
      /** Who is carrying this call ("sim", "vapi-voice", "vapi-web"). Defaults to the adapter's name. */
      provider?: string;
      /** MOCK only: what the simulated party will mean, saved now so the reading can be checked later. */
      truth?: unknown;
      simulated?: { at: Iso; outcome: CallOutcome };
    };

export interface Telephony {
  readonly name: string;
  place(ctx: EffectContext, req: CallRequest): Promise<CallPlacement>;
}

// ── Fax and SMS ───────────────────────────────────────────────────────────

/** MOCK only: something a simulated counterparty will do later. */
export interface FutureWorldEvent {
  at: Iso;
  event: CaseEvent;
  document?: { id: string; kind: string; content: unknown };
}

export interface FaxRequest {
  documentId: string;
  to: Party;
  packet: PacketKind;
  content: unknown;
}

export interface Fax {
  send(ctx: EffectContext, req: FaxRequest): Promise<{ later?: FutureWorldEvent[] }>;
}

export interface Sms {
  send(ctx: EffectContext, req: { to: string; body: string }): Promise<void>;
}

// ── The LLM boundary ──────────────────────────────────────────────────────

/**
 * Reads a transcript or document into structured facts. Results are untrusted:
 * the engine parses them with the schemas in core/facts before using them.
 */
export interface Extractor {
  /** Recorded on every reading, so the timeline shows which model (or script) read it. */
  readonly name: string;
  call(input: {
    party: Party;
    purpose: CallPurpose;
    transcript: string;
    brief: Record<string, unknown>;
    /** When the call happened on the case clock, to resolve "Friday" into a date. */
    now?: Iso;
    /** MOCK only: what a scripted counterparty meant. Real extractors must ignore it. */
    truth?: unknown;
  }): Promise<unknown>;
  document(input: { kind: "signed_order" | "visit_note"; content: unknown }): Promise<unknown>;
}

/** Words a message to the patient from facts that code has already computed. */
export interface Writer {
  sms(kind: SmsKind, facts: Record<string, unknown>, state: CaseState): Promise<string>;
}

export interface Ports {
  clock: Clock;
  telephony: Telephony;
  fax: Fax;
  sms: Sms;
  extractor: Extractor;
  writer: Writer;
}
