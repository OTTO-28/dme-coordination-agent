/**
 * The engine: the only code that performs side effects.
 *
 *   event arrives → reduce into state → decide → reconcile scheduled work
 *   work falls due → run its effect through a port → the result is an event
 *
 * State changes happen inside one transaction per append, under a row lock on
 * the case, so a webhook and a timer can never interleave on the same case.
 */
import { and, asc, eq, inArray, lt, lte, notInArray } from "drizzle-orm";
import { decide } from "@/core/decide";
import { NoteFindings, OrderFields, PatientCallFacts, PcpCallFacts, SupplierCallFacts } from "@/core/facts";
import { buildPacket } from "@/core/packets";
import { reduce } from "@/core/reduce";
import type {
  Action,
  Actor,
  CaseEvent,
  CaseState,
  DirectoryEntry,
  Intake,
  Iso,
  Party,
  PlannedAction,
  StoredEvent,
} from "@/core/types";
import type { Db } from "./db";
import type { CallOutcome, Ports } from "./ports";
import { calls, cases, documents, dueActions, events, type WorldPayload } from "./schema";

const MAX_ATTEMPTS = 3;
/** A step claimed this long ago (wall clock) and still "running" lost its worker: a killed request, a crash. */
const ORPHAN_AFTER_MS = 3 * 60_000;
const STALLED = {
  actor: "system" as const,
  event: {
    type: "system.action_failed" as const,
    key: "stalled",
    error: "The case is open but nothing is scheduled and no one has been asked to help",
  },
};
type DueRow = typeof dueActions.$inferSelect;
type NewEvent = { event: CaseEvent; actor: Actor };

export class Engine {
  constructor(
    readonly db: Db,
    readonly ports: Ports,
  ) {}

  now(): Promise<Iso> {
    return this.ports.clock.now();
  }

  // ── Reading ─────────────────────────────────────────────────────────────

  async loadState(caseId: string): Promise<CaseState> {
    const [row] = await this.db.select().from(cases).where(eq(cases.id, caseId));
    if (!row) throw new Error(`No such case: ${caseId}`);
    return row.state;
  }

  async loadEvents(caseId: string): Promise<StoredEvent[]> {
    const rows = await this.db.select().from(events).where(eq(events.caseId, caseId)).orderBy(asc(events.seq));
    return rows.map((r) => ({ seq: r.seq, at: r.at.toISOString(), actor: r.actor, event: r.payload }));
  }

  // ── Writing ─────────────────────────────────────────────────────────────

  async openCase(input: { caseId: string; intake: Intake; directory: DirectoryEntry[]; world?: unknown }) {
    await this.db
      .insert(cases)
      .values({ id: input.caseId, state: {} as CaseState, lastSeq: 0, world: input.world ?? null });
    return this.append(input.caseId, [
      {
        actor: "system",
        event: { type: "case.opened", caseId: input.caseId, intake: input.intake, directory: input.directory },
      },
    ]);
  }

  /**
   * Record events, let the policy react, and bring scheduled work in line
   * with what the policy now wants. Called with no events it simply asks the
   * policy to look again (a timer firing).
   */
  async append(caseId: string, items: NewEvent[]): Promise<CaseState> {
    return this.settle(await this.commit(caseId, items));
  }

  private async settle(state: CaseState): Promise<CaseState> {
    return (await this.isStalled(state)) ? this.commit(state.caseId, [STALLED]) : state;
  }

  /**
   * Safety net against a gap in the policy: an open case with nothing
   * scheduled, no call in progress and no human asked would sit forever
   * without anyone knowing. That must never happen quietly, so it becomes an
   * escalation.
   */
  private async isStalled(state: CaseState): Promise<boolean> {
    if (state.status !== "open") return false;
    if (state.escalations.some((e) => e.status === "open" || e.resolution?.choice !== "retry")) return false;
    const [busy] = await this.db
      .select({ id: dueActions.id })
      .from(dueActions)
      .where(and(eq(dueActions.caseId, state.caseId), inArray(dueActions.status, ["pending", "running"])))
      .limit(1);
    if (busy) return false;
    const [live] = await this.db
      .select({ id: calls.id })
      .from(calls)
      .where(and(eq(calls.caseId, state.caseId), eq(calls.status, "in_progress")))
      .limit(1);
    return !live;
  }

  /**
   * `first` is a row change that belongs with the events (a call marked
   * ended, together with its call.ended event). It runs under the case lock,
   * in the same transaction. If it reports that it changed nothing, nothing
   * is written and the result is null.
   */
  private async commit(caseId: string, items: NewEvent[]): Promise<CaseState>;
  private async commit(caseId: string, items: NewEvent[], first: (tx: Db) => Promise<boolean>): Promise<CaseState | null>;
  private async commit(caseId: string, items: NewEvent[], first?: (tx: Db) => Promise<boolean>): Promise<CaseState | null> {
    const at = await this.now();
    return this.db.transaction(async (tx) => {
      const [row] = await tx.select().from(cases).where(eq(cases.id, caseId)).for("update");
      if (!row) throw new Error(`No such case: ${caseId}`);
      if (first && !(await first(tx as unknown as Db))) return null;
      let state: CaseState | null = row.lastSeq === 0 ? null : row.state;
      let seq = row.lastSeq;

      const write = async ({ event, actor }: NewEvent) => {
        seq += 1;
        await tx
          .insert(events)
          .values({ caseId, seq, at: new Date(at), actor, type: event.type, payload: event });
        state = reduce(state, { seq, at, actor, event });
      };

      for (const item of items) await write(item);
      if (!state) throw new Error("A case must start with case.opened");

      // The policy may record decisions of its own; let it settle.
      let decision = decide(state, at);
      for (let round = 0; decision.events.length > 0; round++) {
        if (round > 25) throw new Error("Policy did not settle");
        for (const event of decision.events) await write({ event, actor: "policy" });
        decision = decide(state, at);
      }

      await tx.update(cases).set({ state, lastSeq: seq }).where(eq(cases.id, caseId));
      await reconcile(tx as unknown as Db, caseId, decision.actions);
      return state;
    });
  }

  /** A human answers an escalation from the inbox. */
  async resolveEscalation(caseId: string, escalationId: string, choice: string) {
    const esc = (await this.loadState(caseId)).escalations.find((e) => e.id === escalationId);
    // "Try again" on a failed step means run that step again: put it back in the queue with a clean count.
    if (esc?.kind === "system_error" && esc.status === "open" && choice === "retry")
      await this.db
        .update(dueActions)
        .set({ status: "pending", attempts: 0, lastError: null, finishedAt: null })
        .where(and(eq(dueActions.caseId, caseId), eq(dueActions.status, "failed")));
    return this.append(caseId, [{ actor: "human", event: { type: "escalation.resolved", escalationId, choice } }]);
  }

  /**
   * A call finished. Sim calls finish at once; live calls finish by webhook or poll.
   * Returns false when the call was already complete (a webhook and a poll can both arrive).
   */
  async completeCall(callId: string, outcome: CallOutcome): Promise<boolean> {
    const [known] = await this.db.select({ caseId: calls.caseId }).from(calls).where(eq(calls.id, callId));
    if (!known) return false;
    const now = await this.now();
    // One transaction: the call stops being "in progress" at the same instant its
    // event and the follow-up work appear. Done in two steps, anyone looking in
    // between saw a case with no call running and nothing scheduled, and "Play"
    // stopped there; a crash in between left the case stopped for good.
    const state = await this.commit(
      known.caseId,
      [{ actor: "world", event: { type: "call.ended", callId, disposition: outcome.disposition, transcript: outcome.transcript } }],
      async (tx) => {
        const ended = await tx
          .update(calls)
          .set({
            status: "ended",
            disposition: outcome.disposition,
            transcript: outcome.transcript,
            recordingUrl: outcome.recordingUrl ?? null,
            checks: outcome.checks ?? null,
            // A live call's truth (MOCK) was saved when it was placed; do not erase it.
            ...(outcome.truth !== undefined ? { truth: outcome.truth } : {}),
            endedAt: new Date(now),
          })
          .where(and(eq(calls.id, callId), eq(calls.status, "in_progress")))
          .returning({ id: calls.id });
        return ended.length > 0;
      },
    );
    if (!state) return false;
    await this.settle(state);
    return true;
  }

  // ── Time ────────────────────────────────────────────────────────────────

  /**
   * Put back steps whose worker died mid-run (a request killed at its time
   * limit, a crash). Without this the step would stay "running" forever and
   * the case would stop without telling anyone.
   */
  private async reclaim() {
    await this.db
      .update(dueActions)
      .set({ status: "pending", lastError: "Reclaimed: the worker running this step did not finish" })
      .where(and(eq(dueActions.status, "running"), lt(dueActions.claimedAt, new Date(Date.now() - ORPHAN_AFTER_MS))));
  }

  /**
   * Run everything that falls due up to `until`, in time order. `pause` is
   * asked after every step; when it says yes the clock stops where it is (a
   * live call has started and must not have timers fire underneath it).
   */
  async advanceTo(until: Iso, pause?: () => Promise<boolean>): Promise<number> {
    let ran = 0;
    await this.reclaim();
    for (;;) {
      const [next] = await this.db
        .select()
        .from(dueActions)
        .where(and(eq(dueActions.status, "pending"), lte(dueActions.dueAt, new Date(until))))
        .orderBy(asc(dueActions.dueAt), asc(dueActions.id))
        .limit(1);
      if (!next) break;
      const dueAt = next.dueAt.toISOString();
      if (dueAt > (await this.now())) await this.ports.clock.set(dueAt);

      const [claimed] = await this.db
        .update(dueActions)
        .set({ status: "running", attempts: next.attempts + 1, claimedAt: new Date() })
        .where(and(eq(dueActions.id, next.id), eq(dueActions.status, "pending")))
        .returning();
      if (!claimed) continue; // another worker took it
      const ok = await this.run(claimed);
      if (++ran > 5000) throw new Error("Runaway: more than 5000 actions in one advance");
      // A failed step is retried on the next advance, not in this one: a slow or rate-limited
      // provider must not hold one request for the length of every retry added together.
      if (!ok) return ran;
      if (pause && (await pause())) return ran;
    }
    if (until > (await this.now())) await this.ports.clock.set(until);
    return ran;
  }

  async nextDueAt(): Promise<Iso | null> {
    const [next] = await this.db
      .select({ dueAt: dueActions.dueAt })
      .from(dueActions)
      .where(eq(dueActions.status, "pending"))
      .orderBy(asc(dueActions.dueAt))
      .limit(1);
    return next ? next.dueAt.toISOString() : null;
  }

  /** Jump the clock to the next scheduled item and run it. */
  async advanceToNext(): Promise<Iso | null> {
    const next = await this.nextDueAt();
    if (next) await this.advanceTo(next > (await this.now()) ? next : await this.now());
    return next;
  }

  /** Keep advancing until nothing is scheduled. Used by tests and "play". */
  async runUntilQuiet(limit: { until?: Iso; maxJumps?: number } = {}) {
    for (let jumps = 0; jumps < (limit.maxJumps ?? 500); jumps++) {
      const next = await this.nextDueAt();
      if (!next || (limit.until && next > limit.until)) return;
      await this.advanceToNext();
    }
    throw new Error("Case did not go quiet");
  }

  // ── Effects ─────────────────────────────────────────────────────────────

  /** Runs one step. False when it failed (it is then pending again, or failed for good and reported). */
  private async run(row: DueRow): Promise<boolean> {
    try {
      await this.perform(row);
      await this.finish(row.id, "done");
      return true;
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      if (row.attempts < MAX_ATTEMPTS) {
        await this.db.update(dueActions).set({ status: "pending", lastError: error }).where(eq(dueActions.id, row.id));
        return false;
      }
      await this.finish(row.id, "failed", error);
      // A call that could not be placed is a call that reached nobody: the ordinary
      // retry-then-escalate policy for that party handles it, with the reason on record.
      const p = row.payload as Action | WorldPayload;
      if (p.kind === "call" && (await this.completeCall(`call_${row.id}`, { disposition: "failed", transcript: `(the call could not be placed: ${error})` }))) return false;
      await this.append(row.caseId, [
        { actor: "system", event: { type: "system.action_failed", key: row.key, error } },
      ]);
      return false;
    }
  }

  private async finish(id: number, status: "done" | "failed", lastError?: string) {
    await this.db
      .update(dueActions)
      .set({ status, lastError: lastError ?? null, finishedAt: new Date() })
      .where(eq(dueActions.id, id));
  }

  private async perform(row: DueRow) {
    const { caseId } = row;
    const now = await this.now();
    const state = await this.loadState(caseId);
    const ctx = { caseId, now, state };
    const p = row.payload as Action | WorldPayload;

    switch (p.kind) {
      case "wake":
        await this.append(caseId, []);
        return;

      case "call_result":
        await this.completeCall(p.callId, p.outcome);
        return;

      case "world_event": {
        if (p.document)
          await this.db
            .insert(documents)
            .values({ id: p.document.id, caseId, kind: p.document.kind, direction: "in", content: p.document.content, at: new Date(now) })
            .onConflictDoNothing();
        await this.append(caseId, [{ actor: "world", event: p.event }]);
        return;
      }

      case "call": {
        const callId = `call_${row.id}`;
        if (!state.calls[callId]) {
          await this.db
            .insert(calls)
            .values({
              id: callId,
              caseId,
              party: p.party,
              purpose: p.purpose,
              attempt: p.attempt,
              brief: p.brief,
              provider: this.ports.telephony.name,
              status: "in_progress",
              startedAt: new Date(now),
            })
            .onConflictDoNothing();
          await this.append(caseId, [
            { actor: "system", event: { type: "call.started", callId, party: p.party, purpose: p.purpose, attempt: p.attempt } },
          ]);
        }
        const placed = await this.ports.telephony.place(ctx, {
          callId,
          party: p.party,
          purpose: p.purpose,
          attempt: p.attempt,
          phone: phoneOf(state, p.party),
          brief: p.brief,
        });
        if (placed.status === "completed") return this.completeCall(callId, placed.outcome);
        await this.db
          .update(calls)
          .set({
            providerCallId: placed.providerCallId,
            provider: placed.provider ?? this.ports.telephony.name,
            ...(placed.truth !== undefined ? { truth: placed.truth } : {}),
          })
          .where(eq(calls.id, callId));
        if (placed.simulated)
          await this.db
            .insert(dueActions)
            .values({
              caseId,
              key: `world/call/${callId}`,
              origin: "world",
              payload: { kind: "call_result", callId, outcome: placed.simulated.outcome },
              dueAt: new Date(placed.simulated.at),
            })
            .onConflictDoNothing();
        return;
      }

      case "extract_call": {
        const [call] = await this.db.select().from(calls).where(eq(calls.id, p.callId));
        if (!call) throw new Error(`No such call: ${p.callId}`);
        const raw = await this.ports.extractor.call({
          party: call.party,
          purpose: call.purpose,
          transcript: call.transcript ?? "",
          brief: call.brief,
          now: (call.endedAt ?? call.startedAt).toISOString(),
          truth: call.truth ?? undefined,
        });
        const schema =
          call.party.kind === "supplier" ? SupplierCallFacts : call.party.kind === "pcp" ? PcpCallFacts : PatientCallFacts;
        // Whatever the model returned, only a value that fits the schema gets in.
        const facts = schema.parse(raw);
        const reader = this.ports.extractor.name;
        await this.append(caseId, [{ actor: "llm", event: { type: "call.facts_extracted", callId: p.callId, facts, reader } }]);
        return;
      }

      case "send_fax": {
        const documentId = `doc_${row.id}`;
        const content = buildPacket(state, p.packet, p.details, now);
        await this.db
          .insert(documents)
          .values({ id: documentId, caseId, kind: p.packet, direction: "out", content, at: new Date(now) })
          .onConflictDoNothing();
        const sent = await this.ports.fax.send(ctx, { documentId, to: p.to, packet: p.packet, content });
        await this.append(caseId, [
          { actor: "system", event: { type: "fax.sent", to: p.to, packet: p.packet, documentId } },
        ]);
        if (sent.later?.length)
          await this.db
            .insert(dueActions)
            .values(
              sent.later.map((w, i) => ({
                caseId,
                key: `world/${documentId}/${i}`,
                origin: "world" as const,
                payload: { kind: "world_event" as const, event: w.event, document: w.document },
                dueAt: new Date(w.at),
              })),
            )
            .onConflictDoNothing();
        return;
      }

      case "extract_document": {
        const [doc] = await this.db.select().from(documents).where(eq(documents.id, p.documentId));
        if (!doc) throw new Error(`No such document: ${p.documentId}`);
        const raw = await this.ports.extractor.document({ kind: p.docKind, content: doc.content });
        const reader = this.ports.extractor.name;
        const event: CaseEvent =
          p.docKind === "signed_order"
            ? { type: "document.extracted", documentId: p.documentId, kind: "signed_order", fields: OrderFields.parse(raw), reader }
            : { type: "document.extracted", documentId: p.documentId, kind: "visit_note", findings: NoteFindings.parse(raw), reader };
        await this.append(caseId, [{ actor: "llm", event }]);
        return;
      }

      case "send_sms": {
        const body = await this.ports.writer.sms(p.sms, p.facts, state);
        await this.ports.sms.send(ctx, { to: state.intake.patient.phone, body });
        await this.append(caseId, [{ actor: "system", event: { type: "sms.sent", kind: p.sms, body } }]);
        return;
      }
    }
  }
}

function phoneOf(state: CaseState, party: Party): string {
  if (party.kind === "supplier") return state.suppliers[party.id].phone;
  return party.kind === "pcp" ? state.intake.pcp.phone : state.intake.patient.phone;
}

/**
 * Make the pending policy work match what the policy wants: add what is new,
 * revive what was cancelled and is wanted again, cancel what is no longer
 * wanted. Work that already ran is never repeated, because keys are unique.
 */
async function reconcile(tx: Db, caseId: string, wanted: PlannedAction[]) {
  const mine = and(eq(dueActions.caseId, caseId), eq(dueActions.origin, "policy"));
  const keys = wanted.map((w) => w.key);
  const known = keys.length
    ? await tx
        .select({ key: dueActions.key, status: dueActions.status })
        .from(dueActions)
        .where(and(mine, inArray(dueActions.key, keys)))
    : [];
  const status = new Map(known.map((k) => [k.key, k.status]));

  const fresh = wanted.filter((w) => !status.has(w.key));
  if (fresh.length)
    await tx
      .insert(dueActions)
      .values(fresh.map((w) => ({ caseId, key: w.key, origin: "policy" as const, payload: w.action, dueAt: new Date(w.dueAt) })));

  for (const w of wanted.filter((x) => status.get(x.key) === "cancelled"))
    await tx
      .update(dueActions)
      .set({ status: "pending", payload: w.action, dueAt: new Date(w.dueAt) })
      .where(and(mine, eq(dueActions.key, w.key)));

  await tx
    .update(dueActions)
    .set({ status: "cancelled" })
    .where(and(mine, eq(dueActions.status, "pending"), keys.length ? notInArray(dueActions.key, keys) : undefined));
}
