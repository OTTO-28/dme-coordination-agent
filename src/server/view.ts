/**
 * Everything the case page shows, read in one go. Read-only: nothing here
 * changes the case.
 */
import { and, asc, eq } from "drizzle-orm";
import type { CallPurpose, CaseState, Iso, Party, StoredEvent } from "@/core/types";
import type { Engine } from "@/engine/engine";
import { calls, cases, documents, dueActions, type WorldPayload } from "@/engine/schema";
import type { Action } from "@/core/types";
import { DEMO_CASE_ID } from "@/sim/fixtures";
import type { Answerer, World } from "@/sim/world";
import { isScenario, liveCall, type ScenarioName } from "./controls";
import { llmSetup, vapiSetup, type LlmSetup } from "./engine";

export interface CallView {
  id: string;
  party: Party;
  purpose: CallPurpose;
  /** What the policy told the agent for this call. The agent's task is written from it. */
  brief: Record<string, unknown>;
  provider: string;
  status: "in_progress" | "ended";
  disposition: string | null;
  transcript: string | null;
  recordingUrl: string | null;
  checks: { name: string; passed: boolean }[] | null;
  /** MOCK: what a scripted counterparty meant, to check the reader against. */
  truth: unknown;
  startedAt: Iso;
  endedAt: Iso | null;
}

export interface DocumentView {
  id: string;
  kind: string;
  direction: "in" | "out";
  content: unknown;
  at: Iso;
}

export interface PendingView {
  key: string;
  /** "policy": work our code scheduled. "world": MOCK, what a simulated party will do. */
  origin: "policy" | "world";
  dueAt: Iso;
  payload: Action | WorldPayload;
  /** Set when an earlier try failed and the step is waiting to be retried. */
  lastError: string | null;
}

export interface CaseView {
  now: Iso;
  scenario: ScenarioName | null;
  state: CaseState;
  events: StoredEvent[];
  calls: Record<string, CallView>;
  documents: Record<string, DocumentView>;
  pending: PendingView[];
  live: { id: string; provider: string; providerCallId: string | null; party: Party; purpose: CallPurpose; brief: Record<string, unknown> } | null;
  /** Vapi is configured, so the switchboard can route calls to AI voices or a browser. */
  voice: boolean;
  switchboard: Record<string, Answerer>;
  llm: LlmSetup;
}

const iso = (d: Date | null) => (d ? d.toISOString() : null);

export async function loadCaseView(engine: Engine, caseId = DEMO_CASE_ID): Promise<CaseView | null> {
  const [row] = await engine.db.select({ world: cases.world }).from(cases).where(eq(cases.id, caseId));
  if (!row) return null;

  const [now, state, events, callRows, docRows, pendingRows, live] = await Promise.all([
    engine.now(),
    engine.loadState(caseId),
    engine.loadEvents(caseId),
    engine.db.select().from(calls).where(eq(calls.caseId, caseId)),
    engine.db.select().from(documents).where(eq(documents.caseId, caseId)),
    engine.db
      .select()
      .from(dueActions)
      .where(and(eq(dueActions.caseId, caseId), eq(dueActions.status, "pending")))
      .orderBy(asc(dueActions.dueAt), asc(dueActions.id)),
    liveCall(engine, caseId),
  ]);

  const scenario = (row.world as World | null)?.scenario;
  return {
    now,
    scenario: isScenario(scenario) ? scenario : null,
    state,
    events,
    calls: Object.fromEntries(
      callRows.map((c) => [
        c.id,
        {
          id: c.id,
          party: c.party,
          purpose: c.purpose,
          brief: c.brief,
          provider: c.provider,
          status: c.status,
          disposition: c.disposition,
          transcript: c.transcript,
          recordingUrl: c.recordingUrl,
          checks: c.checks,
          truth: c.truth,
          startedAt: c.startedAt.toISOString(),
          endedAt: iso(c.endedAt),
        },
      ]),
    ),
    documents: Object.fromEntries(
      docRows.map((d) => [d.id, { id: d.id, kind: d.kind, direction: d.direction, content: d.content, at: d.at.toISOString() }]),
    ),
    pending: pendingRows.map((p) => ({ key: p.key, origin: p.origin, dueAt: p.dueAt.toISOString(), payload: p.payload, lastError: p.attempts > 0 ? p.lastError : null })),
    live,
    llm: llmSetup(),
    voice: vapiSetup() !== null,
    switchboard: (row.world as World | null)?.switchboard ?? {},
  };
}
