/**
 * Checks on the two documents Medicare needs: the signed Standard Written
 * Order and the doctor's visit note. An LLM reads the documents into fields;
 * this file decides whether they pass.
 *
 * Sources: 42 CFR 410.38(d)(1) for the six order elements; CGS/Noridian
 * signature requirements; LCD L33788 for coverage criteria. See
 * docs/research/medicare-k0001.md.
 */
import { NOTE_CRITERIA, type NoteCriterion, type NoteFindings, type OrderFields } from "../facts";
import { HCPCS, type Intake } from "../types";

export type OrderDefect =
  | "missing_beneficiary"
  | "beneficiary_mismatch"
  | "missing_order_date"
  | "missing_description"
  | "wrong_hcpcs"
  | "description_mismatch"
  | "invalid_quantity"
  | "missing_practitioner"
  | "missing_signature"
  | "stamped_signature";

export const DEFECT_TEXT: Record<OrderDefect, string> = {
  missing_beneficiary: "The patient's name or Medicare number is missing.",
  beneficiary_mismatch: "The patient name does not match our patient.",
  missing_order_date: "The order date is missing.",
  missing_description: "The item description is missing.",
  wrong_hcpcs: `The billing code is not ${HCPCS} (standard manual wheelchair).`,
  description_mismatch: "The item described is not a standard manual wheelchair.",
  invalid_quantity: "The quantity must be 1.",
  missing_practitioner: "The practitioner's name or NPI is missing.",
  missing_signature: "The practitioner's signature is missing.",
  stamped_signature: "The signature is a stamp. Medicare requires a handwritten or electronic signature.",
};

const norm = (s: string) => s.toLowerCase().replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim();

function sameName(a: string, b: string): boolean {
  const ta = new Set(norm(a).split(" "));
  const tb = norm(b).split(" ").filter((t) => t.length > 1);
  // First and last name of ours must both appear on the order.
  return tb.length > 0 && [tb[0], tb[tb.length - 1]].every((t) => ta.has(t));
}

export function validateOrder(fields: OrderFields, intake: Intake): OrderDefect[] {
  const defects: OrderDefect[] = [];

  if (!fields.beneficiaryName && !fields.mbi) defects.push("missing_beneficiary");
  else if (fields.beneficiaryName && !sameName(fields.beneficiaryName, intake.patient.name))
    defects.push("beneficiary_mismatch");

  if (!fields.orderDate) defects.push("missing_order_date");

  const description = fields.itemDescription ? norm(fields.itemDescription) : "";
  if (!description && !fields.hcpcs) defects.push("missing_description");
  if (fields.hcpcs && fields.hcpcs.toUpperCase() !== HCPCS) defects.push("wrong_hcpcs");
  else if (description && !description.includes("wheelchair")) defects.push("description_mismatch");
  else if (description && /power|motor|lightweight|heavy duty|bariatric|scooter/.test(description))
    defects.push("description_mismatch");

  if (fields.quantity != null && fields.quantity !== 1) defects.push("invalid_quantity");
  if (!fields.practitionerName && !fields.practitionerNpi) defects.push("missing_practitioner");
  if (fields.signature === "none") defects.push("missing_signature");
  if (fields.signature === "stamp") defects.push("stamped_signature");

  return defects;
}

export const CRITERION_TEXT: Record<NoteCriterion, string> = {
  mobilityLimitation:
    "A mobility limitation that impairs daily activities (toileting, dressing, bathing…) in the home.",
  caneWalkerInsufficient: "Why a cane or walker is not enough.",
  homeAccess: "That the home has room and access for a wheelchair.",
  willUseRegularly: "That the wheelchair will be used regularly in the home.",
  selfPropelOrCaregiver:
    "That the patient can self-propel, or has a caregiver who is available and willing to help.",
};

/** Criteria the visit note does not clearly support. Empty means the note passes. */
export function checkNote(findings: NoteFindings): NoteCriterion[] {
  return NOTE_CRITERIA.filter((c) => findings[c].status !== "yes");
}
