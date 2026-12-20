/**
 * The reducer: fold one event into the case state.
 *
 * Pure and deterministic. Replaying the event log from the start always
 * rebuilds the same state, which is what makes a case auditable. Rules
 * (supplier qualification, order checks) are applied here, in code, to facts
 * that arrive as events.
 */
import type { PatientCallFacts, PcpCallFacts, SupplierCallFacts } from "./facts";
import { POLICY } from "./policy";
import { checkNote, validateOrder } from "./rules/order";
import { distanceKm, judgeSupplier, rankQualified } from "./rules/suppliers";
import { addBusinessHours, addMinutes, endOfBusinessDay, isCalendarDate, isoDate, nextBusinessDayAt } from "./time";
import type {
  CallRecord,
  CaseEvent,
  CaseState,
  Commitment,
  CommitmentKind,
  HandoffTrack,
  Iso,
  Party,
  StoredEvent,
} from "./types";

export function reduce(prev: CaseState | null, stored: StoredEvent): CaseState {
  const { event, at } = stored;
  if (event.type === "case.opened") return open(event, at);
  if (!prev) throw new Error("The first event of a case must be case.opened");

  const s = structuredClone(prev);
  s.asOf = at;
  apply(s, event, at);
  return s;
}

export function replay(events: StoredEvent[]): CaseState | null {
  return events.reduce<CaseState | null>(reduce, null);
}

// ── case.opened ───────────────────────────────────────────────────────────

const freshHandoff = (round: number): HandoffTrack => ({
  stage: "idle",
  inCall: false,
  packetsSent: 0,
  scheduleAttempts: 0,
  chaseAttempts: 0,
  confirmAttempts: 0,
  reschedules: 0,
  round,
});

function open(e: Extract<CaseEvent, { type: "case.opened" }>, at: Iso): CaseState {
  const suppliers = Object.fromEntries(
    e.directory.map((d) => [
      d.id,
      {
        ...d,
        distanceKm: distanceKm(e.intake.patient.zip, d.zip),
        status: "untried" as const,
        attempts: 0,
        facts: {},
      },
    ]),
  );
  const callOrder = Object.values(suppliers)
    .sort((a, b) => a.distanceKm - b.distanceKm || a.id.localeCompare(b.id))
    .map((x) => x.id);

  return {
    caseId: e.caseId,
    openedAt: at,
    asOf: at,
    status: "open",
    intake: e.intake,
    suppliers,
    callOrder,
    primaryId: null,
    backupId: null,
    order: {
      stage: "not_started",
      inCall: false,
      calls: 0,
      officeAttempts: 0,
      office: {},
      packetDue: false,
      packetsSent: 0,
      nudges: 0,
      nudgeDue: false,
      corrections: 0,
      correctionDue: false,
      patientLeverUsed: false,
    },
    patient: { intro: "pending", inCall: false, calls: 0, attempts: 0, facts: {}, sms: [] },
    handoff: freshHandoff(0),
    commitments: [],
    escalations: [],
    calls: {},
    failedActions: [],
  };
}

// ── helpers ───────────────────────────────────────────────────────────────

/** Known answers overwrite; "unknown" and null never erase something we knew. */
function mergeFacts<T extends object>(known: Partial<T>, next: T): Partial<T> {
  const out: Record<string, unknown> = { ...known };
  for (const [k, v] of Object.entries(next)) {
    const blank = v === null || v === "unknown";
    if (!blank || !(k in out)) out[k] = v;
  }
  return out as Partial<T>;
}

function addCommitment(
  s: CaseState,
  by: Party,
  kind: CommitmentKind,
  description: string,
  madeAt: Iso,
  dueAt: Iso,
  sourceCallId?: string,
): Commitment {
  // A newer promise of the same kind from the same party replaces the old one.
  for (const c of s.commitments)
    if (c.status === "open" && c.kind === kind && sameParty(c.by, by)) c.status = "void";
  const c: Commitment = {
    id: `c${s.commitments.length + 1}`,
    by,
    kind,
    description,
    madeAt,
    dueAt,
    status: "open",
    sourceCallId,
  };
  s.commitments.push(c);
  return c;
}

const sameParty = (a: Party, b: Party) =>
  a.kind === b.kind && (a.kind !== "supplier" || a.id === (b as { id: string }).id);

function settle(s: CaseState, kind: CommitmentKind, status: "kept" | "broken") {
  for (const c of s.commitments) if (c.status === "open" && c.kind === kind) c.status = status;
}

/** Primary is re-ranked freely until hand-off starts; after that it is sticky. */
function selectSuppliers(s: CaseState) {
  const ranked = rankQualified(Object.values(s.suppliers));
  const committed =
    s.handoff.stage !== "idle" && s.handoff.supplierId
      ? ranked.find((x) => x.id === s.handoff.supplierId)
      : undefined;
  const primary = committed ?? ranked[0];
  s.primaryId = primary?.id ?? null;
  s.backupId = ranked.find((x) => x.id !== primary?.id)?.id ?? null;
}

function failSupplier(s: CaseState, supplierId: string, reason: string) {
  const sup = s.suppliers[supplierId];
  sup.status = "failed";
  sup.reason = reason;
  for (const c of s.commitments)
    if (c.status === "open" && c.by.kind === "supplier" && c.by.id === supplierId)
      c.status = "broken";
  if (s.handoff.supplierId === supplierId) s.handoff = freshHandoff(s.handoff.round + 1);
  selectSuppliers(s);
}

function markDelivered(s: CaseState) {
  settle(s, "deliver_equipment", "kept");
  s.handoff.stage = "delivered";
  s.handoff.inCall = false;
  s.status = "delivered";
}

function scheduleDelivery(s: CaseState, supplierId: string, deliveryDate: Iso, at: Iso, callId: string) {
  s.handoff.stage = "scheduled";
  s.handoff.deliveryDate = deliveryDate;
  s.handoff.confirmAttempts = 0;
  s.handoff.chaseAttempts = 0;
  s.handoff.nextCallAt = undefined;
  addCommitment(
    s,
    { kind: "supplier", id: supplierId },
    "deliver_equipment",
    `${s.suppliers[supplierId].name} delivers the wheelchair`,
    at,
    nextBusinessDayAt(deliveryDate, POLICY.handoff.checkHour),
    callId,
  );
}

/** Once both documents have been read, code decides whether they pass. */
function evaluateDocuments(s: CaseState) {
  const { signedOrder, visitNote } = s.order;
  if (!signedOrder?.defects || !visitNote?.missing) return;
  if (signedOrder.defects.length === 0 && visitNote.missing.length === 0) {
    s.order.stage = "valid";
    s.order.correctionDue = false;
  } else {
    s.order.stage = "needs_correction";
    s.order.correctionDue = true;
  }
}

// ── event handlers ────────────────────────────────────────────────────────

function apply(s: CaseState, e: CaseEvent, at: Iso) {
  switch (e.type) {
    case "case.opened":
      return;

    case "call.started": {
      s.calls[e.callId] = {
        callId: e.callId,
        party: e.party,
        purpose: e.purpose,
        attempt: e.attempt,
        startedAt: at,
      };
      if (e.party.kind === "supplier") {
        if (e.purpose === "qualify") {
          const sup = s.suppliers[e.party.id];
          sup.status = "in_call";
          sup.attempts += 1;
          sup.nextAttemptAt = undefined;
        } else {
          s.handoff.inCall = true;
        }
      } else if (e.party.kind === "pcp") {
        s.order.inCall = true;
        s.order.calls += 1;
        if (s.order.stage === "not_started") s.order.stage = "contacting_office";
      } else {
        s.patient.inCall = true;
        s.patient.calls += 1;
        if (e.purpose === "confirm_delivery") s.handoff.stage = "checking_delivery";
      }
      return;
    }

    case "call.ended": {
      const call = s.calls[e.callId];
      if (!call) return;
      call.disposition = e.disposition;
      // An answered call stays "in call" until its facts have been extracted.
      if (e.disposition !== "answered") unanswered(s, call, at);
      return;
    }

    case "call.facts_extracted": {
      const call = s.calls[e.callId];
      if (!call || call.extracted) return;
      call.extracted = true;
      if (call.party.kind === "supplier") {
        const f = e.facts as SupplierCallFacts;
        supplierFacts(s, call, call.party.id, { ...f, deliveryDate: usableDeliveryDate(f.deliveryDate, at), deliveryBusinessDays: usableDays(f.deliveryBusinessDays) }, at);
      } else if (call.party.kind === "pcp") {
        const f = e.facts as PcpCallFacts;
        pcpFacts(s, call, { ...f, promisedBusinessDays: usableDays(f.promisedBusinessDays) }, at);
      } else patientFacts(s, call, e.facts as PatientCallFacts, at);
      return;
    }

    case "fax.sent": {
      if (e.to.kind === "pcp") {
        const o = s.order;
        o.packetDue = false;
        o.packetsSent += 1;
        if (e.packet === "order_correction") {
          o.corrections += 1;
          o.correctionDue = false;
        }
        o.stage = "awaiting_documents";
        addCommitment(
          s,
          { kind: "pcp" },
          "return_signed_order",
          `${s.intake.pcp.practice} returns the signed order and visit note`,
          at,
          endOfBusinessDay(at, o.promisedBusinessDays ?? POLICY.pcp.defaultPromiseBusinessDays),
        );
      } else if (e.to.kind === "supplier") {
        s.handoff.supplierId = e.to.id;
        s.handoff.stage = "packet_sent";
        s.handoff.packetsSent += 1;
        // Give them half an hour to pick the fax up before we call about it.
        s.handoff.nextCallAt = addMinutes(at, 30);
        selectSuppliers(s);
      }
      return;
    }

    case "document.received": {
      if (e.kind === "signed_order") s.order.signedOrder = { documentId: e.documentId };
      else s.order.visitNote = { documentId: e.documentId };
      if (s.order.signedOrder && s.order.visitNote) settle(s, "return_signed_order", "kept");
      return;
    }

    case "document.extracted": {
      if (e.kind === "signed_order" && s.order.signedOrder?.documentId === e.documentId) {
        s.order.signedOrder.fields = e.fields;
        s.order.signedOrder.defects = validateOrder(e.fields, s.intake);
      } else if (e.kind === "visit_note" && s.order.visitNote?.documentId === e.documentId) {
        s.order.visitNote.findings = e.findings;
        s.order.visitNote.missing = checkNote(e.findings);
      }
      evaluateDocuments(s);
      return;
    }

    case "sms.sent":
      s.patient.sms.push({ kind: e.kind, at, body: e.body });
      if (e.kind === "please_call_doctor") s.order.patientLeverUsed = true;
      return;

    case "commitment.broken": {
      const c = s.commitments.find((x) => x.id === e.commitmentId);
      if (!c || c.status !== "open") return;
      c.status = "broken";
      if (c.kind === "return_signed_order") {
        s.order.nudges += 1;
        s.order.nudgeDue = true;
      }
      return;
    }

    case "supplier.failed":
      failSupplier(s, e.supplierId, e.reason);
      return;

    case "delivery.confirmed":
      markDelivered(s);
      return;

    case "escalation.raised":
      s.escalations.push(e.escalation);
      return;

    case "escalation.resolved": {
      const esc = s.escalations.find((x) => x.id === e.escalationId);
      if (!esc || esc.status !== "open") return;
      esc.status = "resolved";
      esc.resolution = { choice: e.choice, at };
      if (e.choice === "retry") retryAfterEscalation(s, esc.kind);
      return;
    }

    case "system.action_failed":
      s.failedActions.push({ key: e.key, error: e.error });
      return;
  }
}

/**
 * The schema lets a reader return any string for a date and any whole number
 * of days. Code acts on them (it schedules checks on those dates), so a value
 * it cannot place is treated as "not stated": the policy then asks again
 * rather than acting on "Friday" or on a delivery promised for 2031.
 */
const MAX_DAYS = 60;
function usableDays(n: number | null | undefined): number | null {
  return typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= MAX_DAYS ? n : null;
}
function usableDeliveryDate(v: string | null | undefined, at: Iso): string | null {
  if (!isCalendarDate(v)) return null;
  const today = isoDate(at);
  return v >= today && v <= isoDate(addMinutes(at, 2 * MAX_DAYS * 24 * 60)) ? v : null;
}

/** A call that reached nobody: voicemail, no answer, or a failed line. */
function unanswered(s: CaseState, call: CallRecord, at: Iso) {
  if (call.party.kind === "supplier") {
    if (call.purpose === "qualify") {
      const sup = s.suppliers[call.party.id];
      if (sup.attempts >= POLICY.supplier.maxAttempts) {
        sup.status = "disqualified";
        sup.reason = `No one reached after ${sup.attempts} calls`;
      } else {
        sup.status = "retry";
        sup.nextAttemptAt = addBusinessHours(at, POLICY.supplier.retryAfterBusinessHours);
      }
      return;
    }
    s.handoff.inCall = false;
    s.handoff.nextCallAt = addBusinessHours(at, POLICY.handoff.retryAfterBusinessHours);
    if (call.purpose === "schedule_delivery") s.handoff.scheduleAttempts += 1;
    else s.handoff.chaseAttempts += 1;
    return;
  }

  if (call.party.kind === "pcp") {
    s.order.inCall = false;
    s.order.officeAttempts += 1;
    s.order.nextOfficeCallAt = addBusinessHours(at, POLICY.pcp.retryAfterBusinessHours);
    return;
  }

  s.patient.inCall = false;
  if (call.purpose === "intro") {
    s.patient.attempts += 1;
    s.patient.nextAttemptAt = addBusinessHours(at, POLICY.patient.retryAfterBusinessHours);
  } else {
    s.handoff.confirmAttempts += 1;
    s.handoff.nextCallAt = addBusinessHours(at, POLICY.handoff.retryAfterBusinessHours);
    // She cannot be reached to confirm, so ask the supplier instead.
    if (s.handoff.confirmAttempts >= POLICY.handoff.maxConfirmAttempts) {
      s.handoff.stage = "chasing";
      s.handoff.nextCallAt = at;
    }
  }
}

function supplierFacts(s: CaseState, call: CallRecord, id: string, facts: SupplierCallFacts, at: Iso) {
  const sup = s.suppliers[id];
  sup.facts = mergeFacts(sup.facts, facts);

  if (call.purpose === "qualify") {
    const verdict = judgeSupplier(sup.facts);
    if (verdict.status === "qualified") {
      sup.status = "qualified";
      sup.reason = undefined;
    } else if (verdict.status === "disqualified") {
      sup.status = "disqualified";
      sup.reason = verdict.reason;
    } else if (sup.attempts >= POLICY.supplier.maxAttempts) {
      sup.status = "disqualified";
      sup.reason = `Could not get clear answers after ${sup.attempts} calls`;
    } else {
      sup.status = "retry";
      sup.nextAttemptAt = addBusinessHours(at, POLICY.supplier.retryAfterBusinessHours);
    }
    selectSuppliers(s);
    return;
  }

  const h = s.handoff;
  h.inCall = false;
  if (h.supplierId !== id) return; // a stale call to a supplier we already dropped

  // "Delivered" only counts on a call that asks about a delivery already promised.
  // One misread hand-off call must not be able to close the case.
  if (facts.delivered === "yes" && call.purpose === "chase_delivery") return markDelivered(s);

  if (facts.offeredHcpcs && judgeSupplier({ offeredHcpcs: facts.offeredHcpcs }).status === "disqualified")
    return failSupplier(s, id, `At hand-off they proposed ${facts.offeredHcpcs}, which does not match the order`);

  if (call.purpose === "schedule_delivery") {
    if (facts.deliveryDate) return scheduleDelivery(s, id, facts.deliveryDate, at, call.callId);
    h.scheduleAttempts += 1;
    h.nextCallAt = addBusinessHours(at, POLICY.handoff.retryAfterBusinessHours);
    // They do not have the order: go back to idle so the packet is re-sent.
    if (facts.orderPacketReceived === "no") h.stage = "idle";
    return;
  }

  // chase_delivery
  settle(s, "deliver_equipment", "broken");
  if (facts.deliveryDate && h.reschedules < POLICY.handoff.maxReschedules) {
    h.reschedules += 1;
    return scheduleDelivery(s, id, facts.deliveryDate, at, call.callId);
  }
  h.chaseAttempts += 1;
  h.nextCallAt = addBusinessHours(at, POLICY.handoff.retryAfterBusinessHours);
}

function pcpFacts(s: CaseState, call: CallRecord, facts: PcpCallFacts, at: Iso) {
  const o = s.order;
  o.inCall = false;
  if (facts.contactName) o.office.contactName = facts.contactName;
  if (facts.faxNumber) o.office.faxNumber = facts.faxNumber;
  if (facts.promisedBusinessDays != null) o.promisedBusinessDays = facts.promisedBusinessDays;

  if (!o.office.faxNumber) {
    // We reached someone but still do not know where to send the order.
    // That counts as a failed attempt, so a run of them still escalates.
    o.officeAttempts += 1;
    o.nextOfficeCallAt = addBusinessHours(at, POLICY.pcp.retryAfterBusinessHours);
    return;
  }
  o.officeAttempts = 0;
  o.nextOfficeCallAt = undefined;

  if (call.purpose === "request_order" || call.purpose === "correct_order") {
    o.packetDue = true;
    return;
  }

  // nudge_order
  o.nudgeDue = false;
  if (facts.packetReceived === "no") {
    o.packetDue = true; // "we never got it": send again, to a named person this time
    return;
  }
  addCommitment(
    s,
    { kind: "pcp" },
    "return_signed_order",
    `${s.intake.pcp.practice} returns the signed order and visit note`,
    at,
    endOfBusinessDay(at, facts.promisedBusinessDays ?? POLICY.pcp.promiseAfterNudgeBusinessDays),
    call.callId,
  );
}

function patientFacts(s: CaseState, call: CallRecord, facts: PatientCallFacts, at: Iso) {
  const p = s.patient;
  p.inCall = false;
  p.facts = mergeFacts(p.facts, facts);

  if (call.purpose === "intro") {
    p.intro = "done";
    p.attempts = 0;
    p.nextAttemptAt = undefined;
    return;
  }

  // confirm_delivery
  if (facts.delivered === "yes") return markDelivered(s);
  if (facts.delivered === "no") {
    settle(s, "deliver_equipment", "broken");
    s.handoff.stage = "chasing";
    s.handoff.nextCallAt = at;
    return;
  }
  s.handoff.confirmAttempts += 1;
  s.handoff.nextCallAt = addBusinessHours(at, POLICY.handoff.retryAfterBusinessHours);
  if (s.handoff.confirmAttempts >= POLICY.handoff.maxConfirmAttempts) s.handoff.stage = "chasing";
}

/** A human looked at an escalation and said "try again". */
function retryAfterEscalation(s: CaseState, kind: string) {
  if (kind === "pcp_unreachable" || kind === "order_stalled") {
    s.order.officeAttempts = 0;
    s.order.nudges = 0;
    s.order.nudgeDue = s.order.stage === "awaiting_documents";
  } else if (kind === "order_defective") {
    s.order.corrections = 0;
    s.order.correctionDue = true;
  } else if (kind === "patient_unreachable") {
    s.patient.attempts = 0;
  } else if (kind === "no_supplier") {
    // Ask every ruled-out supplier afresh: stock and intake change week to week.
    // The call count is kept, so each new call gets a new key and a supplier
    // that has used up its attempts gets exactly one more.
    for (const sup of Object.values(s.suppliers))
      if (sup.status === "disqualified") {
        sup.status = "untried";
        sup.facts = {};
        sup.reason = undefined;
        sup.nextAttemptAt = undefined;
      }
  } else if (kind === "system_error") {
    // The engine puts the failed steps back in the queue (Engine.resolveEscalation).
    s.failedActions = [];
  }
}
