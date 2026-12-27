/**
 * What the walkthrough draws, computed from a recorded event log.
 *
 * Pure, and it uses the system's own reducer and policy: the page folds the
 * log and asks `decide` what is wanted at each moment, exactly as the server
 * does. Nothing here is a second description of the behaviour.
 */
import { decide } from "@/core/decide";
import { reduce } from "@/core/reduce";
import { formatLocal } from "@/core/time";
import type { CaseEvent, CaseState, Commitment, Party, PlannedAction, StoredEvent } from "@/core/types";

export interface Frame {
  e: StoredEvent;
  /** The case after this event. */
  s: CaseState;
}

export function frames(events: StoredEvent[]): Frame[] {
  let s: CaseState | null = null;
  return events.map((e) => ({ e, s: (s = reduce(s, e)) }));
}

/** The work the policy wants pending in this state, soonest first. */
export function wanted(s: CaseState, at = s.asOf): PlannedAction[] {
  return [...decide(s, at).actions].sort((a, b) => a.dueAt.localeCompare(b.dueAt));
}

// ── The chart: one column per event, one lane per party ───────────────────

export type Lane = "patient" | "supplier" | "pcp" | "person";
export type Outcome = "good" | "bad" | "none";

export interface Bar {
  lane: Lane;
  /** Calls to several suppliers overlap; each takes the first free row. */
  row: number;
  from: number;
  /** Column where the call ended, and where it was read (absent when nobody answered). */
  to: number;
  read?: number;
  name: string;
  outcome: Outcome;
}

export type MarkKind = "fax_out" | "paper_in" | "read" | "text" | "missed" | "dropped" | "person";
export interface Mark {
  lane: Lane;
  /** A row no call is using at that moment. */
  row: number;
  col: number;
  kind: MarkKind;
  outcome: Outcome;
}

/** A promise, from the event that recorded it to the event that settled it. */
export interface Span {
  id: string;
  lane: Lane;
  from: number;
  to: number | null;
  status: Commitment["status"];
  text: string;
}

export interface Chart {
  cols: number;
  bars: Bar[];
  marks: Mark[];
  promises: Span[];
  days: { from: number; to: number; label: string }[];
  rows: Record<Lane, number>;
}

const laneOf = (p: Party): Lane => p.kind;

export function chart(fr: Frame[]): Chart {
  const bars: Bar[] = [];
  const marks: Mark[] = [];
  const byCall = new Map<string, Bar>();
  const last = fr[fr.length - 1].s;

  fr.forEach(({ e: { event: e }, s }, i) => {
    const prev = i ? fr[i - 1].s : s;
    switch (e.type) {
      case "call.started": {
        const lane = laneOf(e.party);
        const busy = new Set([...byCall.values()].filter((b) => b.lane === lane && b.to === -1).map((b) => b.row));
        let row = 0;
        while (busy.has(row)) row++;
        const name = e.party.kind === "supplier" ? s.suppliers[e.party.id].name : e.party.kind === "pcp" ? s.intake.pcp.practice : s.intake.patient.name;
        const bar: Bar = { lane, row, from: i, to: -1, name, outcome: "none" };
        byCall.set(e.callId, bar);
        bars.push(bar);
        return;
      }
      case "call.ended":
        byCall.get(e.callId)!.to = i;
        return;
      case "call.facts_extracted": {
        const bar = byCall.get(e.callId)!;
        const party = s.calls[e.callId].party;
        bar.read = i;
        if (party.kind === "supplier") {
          const st = s.suppliers[party.id].status;
          bar.outcome = st === "qualified" ? "good" : st === "disqualified" || st === "failed" ? "bad" : "none";
        } else if (s.status === "delivered") bar.outcome = "good";
        else if (s.handoff.stage === "chasing") bar.outcome = "bad";
        return;
      }
      case "fax.sent":
        marks.push({ lane: laneOf(e.to), col: i, row: 0, kind: "fax_out", outcome: "none" });
        return;
      case "document.received":
        marks.push({ lane: "pcp", col: i, row: 0, kind: "paper_in", outcome: "none" });
        return;
      case "document.extracted": {
        const bad = e.kind === "signed_order" ? s.order.signedOrder?.defects?.length : s.order.visitNote?.missing?.length;
        marks.push({ lane: "pcp", col: i, row: 0, kind: "read", outcome: bad ? "bad" : "good" });
        return;
      }
      case "sms.sent":
        marks.push({ lane: "patient", col: i, row: 0, kind: "text", outcome: "none" });
        return;
      case "commitment.broken": {
        const c = prev.commitments.find((x) => x.id === e.commitmentId)!;
        marks.push({ lane: laneOf(c.by), col: i, row: 0, kind: "missed", outcome: "bad" });
        return;
      }
      case "supplier.failed":
        marks.push({ lane: "supplier", col: i, row: 0, kind: "dropped", outcome: "bad" });
        return;
      case "escalation.raised":
        marks.push({ lane: "person", col: i, row: 0, kind: "person", outcome: "none" });
        return;
    }
  });

  for (const m of marks) {
    const busy = new Set(bars.filter((b) => b.lane === m.lane && b.from <= m.col && m.col <= (b.read ?? b.to)).map((b) => b.row));
    while (busy.has(m.row)) m.row++;
  }

  const promises: Span[] = last.commitments.map((c) => {
    const from = fr.findIndex((f) => f.s.commitments.some((x) => x.id === c.id));
    const to = fr.findIndex((f) => (f.s.commitments.find((x) => x.id === c.id)?.status ?? "open") !== "open");
    return { id: c.id, lane: laneOf(c.by), from, to: to < 0 ? null : to, status: c.status, text: c.description };
  });

  const days: Chart["days"] = [];
  fr.forEach(({ e }, i) => {
    const label = formatLocal(e.at).split(",")[0];
    const d = days[days.length - 1];
    if (d?.label === label) d.to = i;
    else days.push({ from: i, to: i, label });
  });

  const rows = { patient: 1, supplier: 1, pcp: 1, person: 1 } as Record<Lane, number>;
  for (const b of [...bars, ...marks]) rows[b.lane] = Math.max(rows[b.lane], b.row + 1);
  return { cols: fr.length, bars, marks, promises, days, rows };
}

// ── One turn of the loop ──────────────────────────────────────────────────

export interface Change {
  path: string;
  before: string;
  after: string;
}

const show = (v: unknown) => (v === undefined || v === null ? "not set" : typeof v === "string" ? v : JSON.stringify(v));

/** Every leaf of the case state that differs. `asOf` always moves, so it is left out. */
export function stateDiff(a: unknown, b: unknown, path = ""): Change[] {
  if (Object.is(a, b) || path === "asOf") return [];
  const obj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
  if (!obj(b) && !obj(a)) return [{ path, before: show(a), after: show(b) }];
  const x = obj(a) ? a : {};
  const y = obj(b) ? b : {};
  return [...new Set([...Object.keys(x), ...Object.keys(y)])].flatMap((k) => stateDiff(x[k], y[k], path ? `${path}.${k}` : k));
}

/**
 * What reconciling does with one key.
 *   add     new: a row is inserted
 *   wait    already in the table and still wanted: nothing to do
 *   done    still wanted but it already ran: keys are unique, so it never runs again
 *   ran     the work that produced this very event
 *   cancel  was pending, no longer wanted
 */
export type Move = "add" | "wait" | "done" | "ran" | "cancel";

export interface Turn {
  event: StoredEvent;
  before: CaseState;
  after: CaseState;
  changes: Change[];
  wanted: PlannedAction[];
  moves: { key: string; move: Move }[];
  /** The events that the newly added work went on to produce. */
  result: StoredEvent[];
}

/** Is this the event that running this piece of work produces? */
function produces({ action: a }: PlannedAction, e: CaseEvent): boolean {
  const same = (x: Party, y: Party) => x.kind === y.kind && (x.kind !== "supplier" || x.id === (y as { id: string }).id);
  switch (a.kind) {
    case "call":
      return e.type === "call.started" && e.purpose === a.purpose && same(e.party, a.party);
    case "send_fax":
      return e.type === "fax.sent" && e.packet === a.packet && same(e.to, a.to);
    case "send_sms":
      return e.type === "sms.sent" && e.kind === a.sms;
    case "extract_call":
      return e.type === "call.facts_extracted" && e.callId === a.callId;
    case "extract_document":
      return e.type === "document.extracted" && e.documentId === a.documentId;
    case "wake":
      return false;
  }
}

/** One event's full trip round the loop: what it changed, what is wanted now, and what is done about the difference. */
export function turn(fr: Frame[], i: number): Turn {
  const before = fr[i - 1].s;
  const { e: event, s: after } = fr[i];
  const old = new Set(wanted(before).map((w) => w.key));
  const now = wanted(after);
  const nowKeys = new Set(now.map((w) => w.key));
  const added = now.filter((w) => !old.has(w.key));

  const texted = new Set(before.patient.sms.map((m) => m.kind as string));
  const kept = (key: string): Move => (key.startsWith("sms/") && texted.has(key.split("/")[1]) ? "done" : "wait");
  const e = event.event;
  const source =
    e.type === "call.facts_extracted" ? `extract/call/${e.callId}` : e.type === "document.extracted" ? `extract/doc/${e.documentId}` : e.type === "commitment.broken" ? `wake/commitment/${e.commitmentId}` : null;

  const rest = fr.slice(i + 1).map((f) => f.e);
  const result = added.flatMap((w) => rest.find((r) => produces(w, r.event)) ?? []).sort((a, b) => a.seq - b.seq);
  return {
    event,
    before,
    after,
    changes: stateDiff(before, after),
    wanted: now,
    moves: [
      ...added.map((w) => ({ key: w.key, move: "add" as const })),
      ...now.filter((w) => old.has(w.key)).map((w) => ({ key: w.key, move: kept(w.key) })),
      ...[...old].filter((k) => !nowKeys.has(k)).map((key) => ({ key, move: key === source ? ("ran" as const) : ("cancel" as const) })),
    ],
    result,
  };
}
