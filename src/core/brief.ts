/**
 * The one-screen brief a human gets when the system has to stop and ask.
 * Built by code from the case state, so every line in it is a recorded fact.
 */
import { CRITERION_TEXT, DEFECT_TEXT, type OrderDefect } from "./rules/order";
import type { CaseState, Escalation, EscalationKind } from "./types";

export function buildBrief(kind: EscalationKind, s: CaseState): Escalation["brief"] {
  const patient = s.intake.patient.name;
  const practice = s.intake.pcp.practice;
  const suppliers = Object.values(s.suppliers);

  switch (kind) {
    case "no_supplier":
      return {
        summary: `No supplier in the directory can serve ${patient} right now.`,
        tried: suppliers.map((x) => `${x.name}: ${x.reason ?? x.status} (${x.attempts} call${x.attempts === 1 ? "" : "s"})`),
        decisionNeeded: "Where should we look for a supplier next?",
        options: ["retry", "Widen the search beyond this directory", "Call a supplier personally"],
      };
    case "pcp_unreachable":
      return {
        summary: `${practice} has not answered ${s.order.officeAttempts} calls in a row, so the written order request is not moving.`,
        tried: [
          `${s.order.calls} calls to the office line`,
          s.order.patientLeverUsed ? `Asked ${patient} to call the office herself` : "Patient not yet asked to help",
        ],
        decisionNeeded: "How should we reach the office?",
        options: ["retry", "Try a different number or contact for the practice", "Call the office personally"],
      };
    case "order_stalled":
      return {
        summary: `${practice} has missed ${s.order.nudges} promised dates for the signed order.`,
        tried: [
          `Order packet faxed ${s.order.packetsSent} time(s) to ${s.order.office.faxNumber ?? "the office"}`,
          `Contact at the office: ${s.order.office.contactName ?? "none named"}`,
          s.order.patientLeverUsed ? `Asked ${patient} to call the office herself` : "Patient not yet asked to help",
        ],
        decisionNeeded: "The office keeps promising and not delivering. What next?",
        options: ["retry", "Ask the patient to raise it at her next visit", "Call the practice manager personally"],
      };
    case "order_defective": {
      const defects = (s.order.signedOrder?.defects ?? []) as OrderDefect[];
      const missing = s.order.visitNote?.missing ?? [];
      return {
        summary: `${practice} has sent paperwork ${s.order.corrections + 1} times and it still would not pass Medicare review.`,
        tried: [
          ...defects.map((d) => `Order: ${DEFECT_TEXT[d]}`),
          ...missing.map((m) => `Visit note does not show: ${CRITERION_TEXT[m]}`),
          `${s.order.corrections} correction request(s) sent`,
        ],
        decisionNeeded: "Does this need a clinician-to-clinician conversation?",
        options: ["retry", "Speak to the doctor directly", "Request a new visit to document medical need"],
      };
    }
    case "patient_unreachable":
      return {
        summary: `${patient} has not answered ${s.patient.attempts} calls. Supplier and order work continue, but delivery cannot be arranged without her.`,
        tried: [`${s.patient.calls} calls`, `${s.patient.sms.length} text message(s)`],
        decisionNeeded: "How should we reach her?",
        options: ["retry", "Try a family member or caregiver", "Send a letter"],
      };
    case "weight_exceeds_code":
      return {
        summary: `${patient} says she weighs over 250 lb. K0001 is only for patients up to 250 lb, so the order would need a different code with stricter Medicare rules.`,
        tried: ["Asked the patient on the introduction call"],
        decisionNeeded: "A clinician must decide the right equipment. Who contacts the doctor?",
        options: ["I will raise it with the doctor", "Patient's answer was wrong; continue with K0001"],
      };
    case "consent_missing":
      return {
        summary: `Intake does not record ${patient}'s consent for automated calls or her HIPAA authorisation. The system will not contact anyone without both.`,
        tried: [],
        decisionNeeded: "Collect the missing consent.",
        options: ["Consent collected; continue"],
      };
    case "system_error":
      return {
        summary: "A step failed repeatedly and the system could not recover on its own.",
        tried: s.failedActions.map((f) => `${f.key}: ${f.error}`),
        decisionNeeded: "Check the failing step.",
        options: ["retry"],
      };
  }
}
