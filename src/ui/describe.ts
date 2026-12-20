/**
 * Plain-language text for the case page: one sentence per event and per
 * scheduled action. Pure functions of the event and the case state.
 */
import type { NoteFindings, OrderFields } from "@/core/facts";
import { NOTE_CRITERIA } from "@/core/facts";
import { CRITERION_TEXT, DEFECT_TEXT, type OrderDefect } from "@/core/rules/order";
import { formatDay } from "@/core/time";
import type {
  Action,
  Actor,
  CallPurpose,
  CaseEvent,
  CaseState,
  Disposition,
  HandoffStage,
  OrderStage,
  PacketKind,
  Party,
  SmsKind,
  SupplierStatus,
} from "@/core/types";
import type { WorldPayload } from "@/engine/schema";

export function partyName(s: CaseState, p: Party): string {
  if (p.kind === "supplier") return s.suppliers[p.id]?.name ?? p.id;
  if (p.kind === "pcp") return s.intake.pcp.practice;
  return s.intake.patient.name.split(" ")[0];
}

export const PURPOSE: Record<CallPurpose, string> = {
  qualify: "check they can supply a K0001",
  schedule_delivery: "confirm they have the order and get a delivery date",
  chase_delivery: "chase the missed delivery",
  request_order: "ask for the written order",
  nudge_order: "follow up on the unsigned order",
  correct_order: "explain what must be fixed on the order",
  intro: "introduce the plan and ask four coverage questions",
  confirm_delivery: "check the wheelchair arrived",
};

export const DISPOSITION: Record<Disposition, string> = {
  answered: "answered",
  voicemail: "went to voicemail",
  no_answer: "rang out, no answer",
  failed: "failed to connect",
};

export const PACKET: Record<PacketKind, string> = {
  order_request: "the pre-filled order for signature",
  order_correction: "a correction request for the order",
  supplier_handoff: "the hand-off packet (signed order, visit note, patient details)",
};

export const SMS_KIND: Record<SmsKind, string> = {
  case_started: "case started",
  missed_call: "missed call",
  supplier_found: "supplier found",
  order_signed: "order signed",
  please_call_doctor: "please call your doctor",
  delivery_scheduled: "delivery scheduled",
  supplier_changed: "supplier changed",
  delivered: "delivered",
};

export const SUPPLIER_STATUS: Record<SupplierStatus, string> = {
  untried: "Not called",
  in_call: "On a call",
  retry: "Call back",
  qualified: "Qualified",
  disqualified: "Ruled out",
  failed: "Dropped",
};

export const ORDER_STAGES: { stage: OrderStage; label: string }[] = [
  { stage: "not_started", label: "Not started" },
  { stage: "contacting_office", label: "Reaching the office" },
  { stage: "awaiting_documents", label: "Waiting for signature" },
  { stage: "needs_correction", label: "Needs correction" },
  { stage: "valid", label: "Passes Medicare checks" },
];

export const HANDOFF_STAGES: { stage: HandoffStage; label: string }[] = [
  { stage: "idle", label: "Waiting for order + supplier" },
  { stage: "packet_sent", label: "Order sent to supplier" },
  { stage: "scheduled", label: "Delivery scheduled" },
  { stage: "checking_delivery", label: "Checking it arrived" },
  { stage: "chasing", label: "Chasing the supplier" },
  { stage: "delivered", label: "Delivered" },
];

/** What each actor means on the timeline. This legend is the "where AI sits" picture. */
export const ACTOR: Record<Actor, { label: string; meaning: string }> = {
  policy: { label: "Code decided", meaning: "The policy recorded a decision of its own: a broken promise, a dropped supplier, an escalation. Rules applied to incoming facts show as \"→ Code\" lines under the event that fed them." },
  system: { label: "Code acted", meaning: "The engine carried out a step the policy scheduled: a call, a fax, a text." },
  llm: { label: "AI read", meaning: "A model read a transcript or document into fixed fields. Code then judged them." },
  world: { label: "Outside world", meaning: "Something a supplier, the doctor's office or Eleanor did." },
  human: { label: "Human", meaning: "A person answered an escalation." },
};

export interface Described {
  title: string;
  detail?: string;
}

const yesNo = (v: string | undefined | null) => (v === "yes" ? "yes" : v === "no" ? "no" : "unknown");

export function describeEvent(s: CaseState, e: CaseEvent): Described {
  switch (e.type) {
    case "case.opened":
      return {
        title: `Case opened: ${e.intake.equipment.description.toLowerCase()} (${e.intake.equipment.hcpcs}) for ${e.intake.patient.name}`,
        detail: `${e.directory.length} suppliers in the directory. ${e.intake.status}.`,
      };
    case "call.started": {
      const c = s.calls[e.callId];
      return {
        title: `Calling ${partyName(s, e.party)} to ${PURPOSE[e.purpose]}`,
        detail: c && e.attempt > 1 ? `Attempt ${e.attempt}` : undefined,
      };
    }
    case "call.ended": {
      const c = s.calls[e.callId];
      return { title: `${c ? partyName(s, c.party) : "Call"}: ${DISPOSITION[e.disposition]}` };
    }
    case "call.facts_extracted":
      return { title: `Read the call: ${e.facts.summary || "no summary"}` };
    case "fax.sent":
      return { title: `Faxed ${PACKET[e.packet]} to ${partyName(s, e.to)}` };
    case "document.received":
      return {
        title: `${e.kind === "signed_order" ? "Signed order" : "Visit note"} arrived by ${e.via === "esign" ? "e-signature" : "fax"}`,
      };
    case "document.extracted": {
      if (e.kind === "signed_order") {
        const f = e.fields;
        return {
          title: `Read the order: ${f.hcpcs ?? "no code"}, ${f.itemDescription ?? "no description"}, signature ${f.signature}`,
          detail: `Code then checks it against the six Medicare order elements.`,
        };
      }
      const shown = NOTE_CRITERIA.filter((c) => (e.findings as NoteFindings)[c].status === "yes").length;
      return {
        title: `Read the visit note: ${shown} of ${NOTE_CRITERIA.length} coverage criteria documented`,
        detail: `Code then checks each criterion against the Medicare coverage rule (LCD L33788).`,
      };
    }
    case "sms.sent":
      return { title: `Texted ${s.intake.patient.name.split(" ")[0]} (${SMS_KIND[e.kind]})`, detail: e.body };
    case "commitment.broken": {
      const c = s.commitments.find((x) => x.id === e.commitmentId);
      return { title: `Promise missed: ${c?.description ?? e.commitmentId}`, detail: c ? `Was due ${formatDay(c.dueAt)}` : undefined };
    }
    case "supplier.failed":
      return { title: `Dropped ${s.suppliers[e.supplierId]?.name ?? e.supplierId}`, detail: e.reason };
    case "escalation.raised":
      return { title: `Asked a person: ${e.escalation.brief.decisionNeeded}`, detail: e.escalation.brief.summary };
    case "escalation.resolved":
      return { title: `A person answered: ${e.choice === "retry" ? "try again" : e.choice}` };
    case "delivery.confirmed":
      return { title: `Delivery confirmed by the ${e.source}` };
    case "system.action_failed":
      return { title: `A step failed: ${e.key}`, detail: e.error };
  }
}

export function describeAction(s: CaseState, a: Action | WorldPayload): string {
  switch (a.kind) {
    case "call":
      return `Call ${partyName(s, a.party)} to ${PURPOSE[a.purpose]}${a.attempt > 1 ? ` (attempt ${a.attempt})` : ""}`;
    case "extract_call":
      return "Read the call transcript";
    case "send_fax":
      return `Fax ${PACKET[a.packet]} to ${partyName(s, a.to)}`;
    case "extract_document":
      return `Read the ${a.docKind === "signed_order" ? "signed order" : "visit note"}`;
    case "send_sms":
      return `Text ${s.intake.patient.name.split(" ")[0]} (${SMS_KIND[a.sms]})`;
    case "wake":
      return a.reason;
    case "call_result":
      return "The call in progress ends";
    case "world_event":
      return a.event.type === "document.received"
        ? `${partyName(s, { kind: "pcp" })} faxes back the ${a.event.kind === "signed_order" ? "signed order" : "visit note"}`
        : a.event.type;
  }
}

/**
 * The six elements Medicare requires on a Standard Written Order, as rows:
 * what the reader found, and which defects (decided by code) belong to the row.
 */
export const ORDER_CHECKS: { label: string; value: (f: OrderFields) => string | null; defects: OrderDefect[] }[] = [
  { label: "Patient", value: (f) => f.beneficiaryName, defects: ["missing_beneficiary", "beneficiary_mismatch"] },
  { label: "Order date", value: (f) => f.orderDate, defects: ["missing_order_date"] },
  {
    label: "Item",
    value: (f) => [f.itemDescription, f.hcpcs ? `(${f.hcpcs})` : null].filter(Boolean).join(" ") || null,
    defects: ["missing_description", "wrong_hcpcs", "description_mismatch"],
  },
  { label: "Quantity", value: (f) => (f.quantity === null || f.quantity === undefined ? null : String(f.quantity)), defects: ["invalid_quantity"] },
  {
    label: "Practitioner",
    value: (f) => [f.practitionerName, f.practitionerNpi ? `NPI ${f.practitionerNpi}` : null].filter(Boolean).join(", ") || null,
    defects: ["missing_practitioner"],
  },
  {
    label: "Signature",
    value: (f) => (f.signature === "none" ? null : `${f.signature}${f.signatureDate ? `, dated ${f.signatureDate}` : ""}`),
    defects: ["missing_signature", "stamped_signature"],
  },
];

/** Short names for the five coverage criteria the visit note must show. */
export const CRITERION_SHORT: Record<(typeof NOTE_CRITERIA)[number], string> = {
  mobilityLimitation: "Mobility limits daily activities at home",
  caneWalkerInsufficient: "A cane or walker is not enough",
  homeAccess: "Home has room for a wheelchair",
  willUseRegularly: "Will use it regularly",
  selfPropelOrCaregiver: "Can self-propel, or has a caregiver",
};

export const defectText = (d: string) => DEFECT_TEXT[d as OrderDefect] ?? d;
export const criterionText = (c: string) => CRITERION_TEXT[c as keyof typeof CRITERION_TEXT] ?? c;
export { yesNo };
