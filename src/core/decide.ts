/**
 * The policy: given the case state and the time, what should be in flight?
 *
 * Pure code, no LLM. It returns the complete set of pending work, each item
 * with a stable key, and the engine reconciles that set against what is
 * already scheduled (insert what is new, cancel what is no longer wanted).
 * Because the answer depends only on (state, now), any decision can be
 * reproduced from the event log.
 */
import { buildBrief } from "./brief";
import { NOTE_CRITERIA } from "./facts";
import { POLICY } from "./policy";
import { estimateCost } from "./rules/cost";
import { CRITERION_TEXT, DEFECT_TEXT, type OrderDefect } from "./rules/order";
import { judgeSupplier } from "./rules/suppliers";
import { formatDay, later, nextBusinessMoment, yearOf } from "./time";
import {
  HCPCS,
  type Action,
  type CaseEvent,
  type CaseState,
  type Decision,
  type EscalationKind,
  type Iso,
  type PlannedAction,
  type SmsKind,
} from "./types";

class Plan {
  events: CaseEvent[] = [];
  actions: PlannedAction[] = [];
  constructor(
    readonly s: CaseState,
    readonly now: Iso,
  ) {}

  add(key: string, dueAt: Iso, action: Action) {
    this.actions.push({ key, dueAt, action });
  }

  /** Calls only go out when offices are open. */
  call(key: string, notBefore: Iso | undefined, action: Extract<Action, { kind: "call" }>) {
    this.add(key, nextBusinessMoment(later(this.now, notBefore ?? this.now)), action);
  }

  sms(kind: SmsKind, facts: Record<string, unknown>, key: string = kind) {
    if (!this.s.intake.patient.consent.sms) return;
    this.add(`sms/${key}`, this.now, { kind: "send_sms", sms: kind, facts });
  }

  /** A track is parked while a human owns the problem. */
  parked(...kinds: EscalationKind[]): boolean {
    return this.s.escalations.some(
      (e) => kinds.includes(e.kind) && (e.status === "open" || e.resolution?.choice !== "retry"),
    );
  }

  escalate(kind: EscalationKind) {
    if (this.parked(kind)) return;
    if (this.events.some((e) => e.type === "escalation.raised" && e.escalation.kind === kind)) return;
    const n = this.s.escalations.length + this.events.filter((e) => e.type === "escalation.raised").length;
    this.events.push({
      type: "escalation.raised",
      escalation: {
        id: `esc${n + 1}`,
        kind,
        raisedAt: this.now,
        status: "open",
        brief: buildBrief(kind, this.s),
      },
    });
  }
}

export function decide(s: CaseState, now: Iso): Decision {
  const p = new Plan(s, now);
  const { consent } = s.intake.patient;

  if (s.status === "delivered") {
    p.sms("delivered", { cost: estimateCost(yearOf(now), s.patient.facts.deductibleMet ?? "unknown") });
    return p;
  }
  if (!consent.aiCalls || !consent.hipaaAuthorization) {
    p.escalate("consent_missing");
    return p;
  }

  extraction(p);
  commitments(p);
  supplierTrack(p);
  orderTrack(p);
  patientTrack(p);
  handoffTrack(p);
  if (s.failedActions.length) p.escalate("system_error");
  return p;
}

// ── Reading what came back ────────────────────────────────────────────────

/**
 * The only places an LLM touches the case: every answered call and every
 * received document is read into structured facts. The policy schedules the
 * reading; it never lets the reader choose the next step.
 */
function extraction(p: Plan) {
  for (const call of Object.values(p.s.calls))
    if (call.disposition === "answered" && !call.extracted)
      p.add(`extract/call/${call.callId}`, p.now, { kind: "extract_call", callId: call.callId });

  const { signedOrder, visitNote } = p.s.order;
  if (signedOrder && !signedOrder.fields)
    p.add(`extract/doc/${signedOrder.documentId}`, p.now, {
      kind: "extract_document",
      documentId: signedOrder.documentId,
      docKind: "signed_order",
    });
  if (visitNote && !visitNote.findings)
    p.add(`extract/doc/${visitNote.documentId}`, p.now, {
      kind: "extract_document",
      documentId: visitNote.documentId,
      docKind: "visit_note",
    });
}

// ── Commitments ───────────────────────────────────────────────────────────

/**
 * A promise about paperwork is broken the moment its due time passes with
 * nothing received. A delivery promise is different: when it falls due we
 * check with the patient first (see handoffTrack).
 */
function commitments(p: Plan) {
  for (const c of p.s.commitments) {
    if (c.status !== "open" || c.kind === "deliver_equipment") continue;
    if (p.now >= c.dueAt) p.events.push({ type: "commitment.broken", commitmentId: c.id });
    else p.add(`wake/commitment/${c.id}`, c.dueAt, { kind: "wake", reason: `Check: ${c.description}` });
  }
}

// ── Suppliers ─────────────────────────────────────────────────────────────

function supplierTrack(p: Plan) {
  const { s } = p;
  if (p.parked("no_supplier")) return;
  const all = s.callOrder.map((id) => s.suppliers[id]);
  const qualified = all.filter((x) => x.status === "qualified").length;
  if (qualified >= POLICY.supplier.wanted) return;

  const inCall = all.filter((x) => x.status === "in_call").length;
  const waiting = all.filter((x) => x.status === "retry");
  const untried = all.filter((x) => x.status === "untried");
  // Never more calls in flight than suppliers we still need: ringing the whole
  // list at once wastes their time and collects promises we would then drop.
  const needed = POLICY.supplier.wanted - qualified;
  const slots = Math.max(0, Math.min(POLICY.supplier.maxConcurrentCalls, needed) - inCall);

  // Suppliers that can be rung now come first; a supplier waiting on a
  // call-back time only takes a slot when nobody else can be tried sooner.
  const isDue = (x: (typeof all)[number]) => (x.nextAttemptAt ?? p.now) <= p.now;
  const ready = [...waiting.filter(isDue), ...untried];
  const later_ = waiting.filter((x) => !isDue(x)).sort((a, b) => a.nextAttemptAt!.localeCompare(b.nextAttemptAt!));
  const picked = [...ready, ...later_].slice(0, slots);

  for (const sup of picked) {
    const verdict = judgeSupplier(sup.facts);
    p.call(`call/supplier/${sup.id}/qualify/${sup.attempts + 1}`, sup.nextAttemptAt, {
      kind: "call",
      party: { kind: "supplier", id: sup.id },
      purpose: "qualify",
      attempt: sup.attempts + 1,
      // Minimum necessary: a ZIP and coverage type, never the patient's name.
      brief: {
        supplierName: sup.name,
        item: `standard manual wheelchair (${HCPCS})`,
        coverage: s.intake.patient.coverage,
        patientZip: s.intake.patient.zip,
        stillNeeded: verdict.status === "incomplete" ? verdict.missing : [],
      },
    });
  }

  const exhausted = !waiting.length && !untried.length && !inCall;
  if (exhausted && qualified === 0 && !s.handoff.supplierId) p.escalate("no_supplier");
}

// ── PCP order ─────────────────────────────────────────────────────────────

function orderTrack(p: Plan) {
  const { s } = p;
  const o = s.order;
  if (o.stage === "valid" || o.inCall) return;
  if (p.parked("pcp_unreachable", "order_stalled", "order_defective")) return;

  const defects = ((o.signedOrder?.defects ?? []) as OrderDefect[]).map((d) => DEFECT_TEXT[d]);
  const missing = (o.visitNote?.missing ?? []).map((m) => CRITERION_TEXT[m]);

  if (o.packetDue && o.office.faxNumber) {
    const correction = o.signedOrder?.defects !== undefined && defects.length + missing.length > 0;
    p.add(`fax/pcp/${o.packetsSent + 1}`, p.now, {
      kind: "send_fax",
      to: { kind: "pcp" },
      packet: correction ? "order_correction" : "order_request",
      details: {
        faxNumber: o.office.faxNumber,
        attention: o.office.contactName ?? null,
        defects,
        missing,
        noteCriteria: NOTE_CRITERIA.map((c) => CRITERION_TEXT[c]),
      },
    });
    return;
  }

  if (o.officeAttempts >= POLICY.pcp.maxUnansweredCalls) return p.escalate("pcp_unreachable");
  if (o.nudges > POLICY.pcp.maxNudges) return p.escalate("order_stalled");
  if (o.correctionDue && o.corrections >= POLICY.pcp.maxCorrections) return p.escalate("order_defective");

  // The patient is the strongest lever on a stuck office, so use her early.
  if (
    !o.patientLeverUsed &&
    (o.nudges >= POLICY.pcp.patientLeverAfterNudges || o.officeAttempts >= 2)
  )
    p.sms("please_call_doctor", { practice: s.intake.pcp.practice, phone: s.intake.pcp.phone });

  const purpose =
    o.stage === "not_started" || o.stage === "contacting_office"
      ? "request_order"
      : o.correctionDue
        ? "correct_order"
        : o.nudgeDue
          ? "nudge_order"
          : null;
  if (!purpose) return;

  p.call(`call/pcp/${o.calls + 1}/${purpose}`, o.nextOfficeCallAt, {
    kind: "call",
    party: { kind: "pcp" },
    purpose,
    attempt: o.calls + 1,
    brief: {
      practice: s.intake.pcp.practice,
      doctor: s.intake.pcp.name,
      patientName: s.intake.patient.name,
      item: `standard manual wheelchair (${HCPCS})`,
      background: s.intake.status,
      contactName: o.office.contactName ?? null,
      faxNumber: o.office.faxNumber ?? null,
      packetsSent: o.packetsSent,
      missedDates: o.nudges,
      defects,
      missing,
    },
  });
}

// ── Patient ───────────────────────────────────────────────────────────────

function patientTrack(p: Plan) {
  const { s } = p;
  const pt = s.patient;

  p.sms("case_started", {
    patientName: s.intake.patient.name,
    item: s.intake.equipment.description,
    doctor: s.intake.pcp.name,
  });

  if (pt.intro === "pending" && !pt.inCall) {
    if (pt.attempts >= POLICY.patient.maxAttempts) p.escalate("patient_unreachable");
    else if (!p.parked("patient_unreachable")) {
      if (pt.attempts >= 1) p.sms("missed_call", {});
      p.call(`call/patient/${pt.calls + 1}/intro`, pt.nextAttemptAt, {
        kind: "call",
        party: { kind: "patient" },
        purpose: "intro",
        attempt: pt.calls + 1,
        brief: {
          patientName: s.intake.patient.name,
          item: s.intake.equipment.description,
          doctor: s.intake.pcp.name,
          ask: ["weightUnder250Lb", "canSelfPropelOrHasCaregiver", "homeAccessOk", "deductibleMet"],
        },
      });
    }
  }

  if (pt.facts.weightUnder250Lb === "no") p.escalate("weight_exceeds_code");

  if (s.primaryId && s.handoff.round === 0)
    p.sms("supplier_found", { supplierName: s.suppliers[s.primaryId].name });
  if (s.order.stage === "valid") p.sms("order_signed", { doctor: s.intake.pcp.name });
}

// ── Hand-off and delivery ─────────────────────────────────────────────────

function handoffTrack(p: Plan) {
  const { s } = p;
  const h = s.handoff;
  if (h.inCall || h.stage === "delivered") return;

  const cost = estimateCost(yearOf(h.deliveryDate ?? p.now), s.patient.facts.deductibleMet ?? "unknown");
  if (h.round > 0 && s.primaryId)
    p.sms("supplier_changed", { supplierName: s.suppliers[s.primaryId].name }, `supplier_changed/${h.round}`);

  if (h.stage === "idle") {
    const ready =
      s.order.stage === "valid" &&
      s.primaryId !== null &&
      s.patient.intro === "done" &&
      !p.parked("weight_exceeds_code");
    if (!ready) return;
    const id = s.primaryId!;
    if (h.scheduleAttempts >= POLICY.handoff.maxScheduleAttempts)
      return void p.events.push({
        type: "supplier.failed",
        supplierId: id,
        reason: "Could not confirm they received the order",
      });
    p.add(`fax/supplier/${id}/${h.round}/${h.packetsSent + 1}`, p.now, {
      kind: "send_fax",
      to: { kind: "supplier", id },
      packet: "supplier_handoff",
      details: {
        supplierName: s.suppliers[id].name,
        orderDocumentId: s.order.signedOrder?.documentId ?? null,
        noteDocumentId: s.order.visitNote?.documentId ?? null,
        hcpcs: HCPCS,
      },
    });
    return;
  }

  const id = h.supplierId!;
  const sup = s.suppliers[id];
  const party = { kind: "supplier" as const, id };
  const handoffBrief = {
    supplierName: sup.name,
    contactName: sup.facts.contactName ?? null,
    patientName: s.intake.patient.name,
    patientAddress: s.intake.patient.address,
    patientPhone: s.intake.patient.phone,
    item: `standard manual wheelchair (${HCPCS})`,
    promisedDeliveryDate: h.deliveryDate ?? null,
  };

  if (h.stage === "packet_sent") {
    if (h.scheduleAttempts >= POLICY.handoff.maxScheduleAttempts)
      return void p.events.push({
        type: "supplier.failed",
        supplierId: id,
        reason: "Agreed to supply, then stopped answering when we sent the order",
      });
    p.call(`call/supplier/${id}/schedule/${h.round}/${h.packetsSent}.${h.scheduleAttempts + 1}`, h.nextCallAt, {
      kind: "call",
      party,
      purpose: "schedule_delivery",
      attempt: h.scheduleAttempts + 1,
      brief: handoffBrief,
    });
    return;
  }

  if (h.stage === "scheduled") {
    p.sms(
      "delivery_scheduled",
      { supplierName: sup.name, deliveryDay: formatDay(h.deliveryDate!), cost },
      `delivery_scheduled/${h.round}/${h.reschedules}`,
    );
  }

  if (h.stage === "scheduled" || h.stage === "checking_delivery") {
    if (s.patient.inCall) return;
    const due = s.commitments.find((c) => c.status === "open" && c.kind === "deliver_equipment")?.dueAt;
    p.call(`call/patient/${s.patient.calls + 1}/confirm_delivery`, later(due ?? p.now, h.nextCallAt ?? p.now), {
      kind: "call",
      party: { kind: "patient" },
      purpose: "confirm_delivery",
      attempt: h.confirmAttempts + 1,
      brief: {
        patientName: s.intake.patient.name,
        supplierName: sup.name,
        deliveryDay: formatDay(h.deliveryDate!),
      },
    });
    return;
  }

  // chasing: the chair did not arrive, or nobody can confirm that it did.
  if (h.chaseAttempts >= POLICY.handoff.maxChaseAttempts)
    return void p.events.push({
      type: "supplier.failed",
      supplierId: id,
      reason: "Promised a delivery date, missed it, and could not be reached",
    });
  p.call(`call/supplier/${id}/chase/${h.round}/${h.reschedules}.${h.chaseAttempts + 1}`, h.nextCallAt, {
    kind: "call",
    party,
    purpose: "chase_delivery",
    attempt: h.chaseAttempts + 1,
    brief: handoffBrief,
  });
}
