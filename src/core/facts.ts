/**
 * The shapes an LLM is allowed to hand back.
 *
 * An LLM reads a call transcript or a document and fills one of these. It
 * reports what was said; it never decides what happens next. Every result is
 * parsed with these schemas before it becomes an event, and "unknown" is a
 * first-class answer so the model is not pushed into guessing.
 */
import { z } from "zod";

const tri = z.enum(["yes", "no", "unknown"]);

export const SupplierCallFacts = z.object({
  contactName: z.string().nullable(),
  acceptingNewMedicare: tri,
  stocksK0001: tri,
  /** The billing code of what they would actually supply, if they named one. */
  offeredHcpcs: z.string().nullable(),
  servesPatientZip: tri,
  /** Will they accept Medicare assignment for all 13 rental months? */
  acceptsAssignment: tri,
  deliveryBusinessDays: z.number().int().min(0).nullable(),
  // Asked on hand-off and chase calls:
  orderPacketReceived: tri,
  deliveryDate: z.string().nullable(),
  delivered: tri,
  summary: z.string(),
});
export type SupplierCallFacts = z.infer<typeof SupplierCallFacts>;

export const PcpCallFacts = z.object({
  contactName: z.string().nullable(),
  faxNumber: z.string().nullable(),
  verbalOrderInChart: tri,
  /** Did the office confirm it has our order packet? */
  packetReceived: tri,
  /** Business days until they say the signed order will come back. */
  promisedBusinessDays: z.number().int().min(0).nullable(),
  summary: z.string(),
});
export type PcpCallFacts = z.infer<typeof PcpCallFacts>;

export const PatientCallFacts = z.object({
  weightUnder250Lb: tri,
  canSelfPropelOrHasCaregiver: tri,
  homeAccessOk: tri,
  deductibleMet: tri,
  delivered: tri,
  summary: z.string(),
});
export type PatientCallFacts = z.infer<typeof PatientCallFacts>;

export const OrderFields = z.object({
  beneficiaryName: z.string().nullable(),
  mbi: z.string().nullable(),
  orderDate: z.string().nullable(),
  itemDescription: z.string().nullable(),
  hcpcs: z.string().nullable(),
  quantity: z.number().nullable(),
  practitionerName: z.string().nullable(),
  practitionerNpi: z.string().nullable(),
  signature: z.enum(["handwritten", "electronic", "stamp", "none"]),
  signatureDate: z.string().nullable(),
});
export type OrderFields = z.infer<typeof OrderFields>;

const criterion = z.object({ status: tri, evidence: z.string().nullable() });

/** Medicare coverage criteria for a manual wheelchair (LCD L33788, A–D and F/G). */
export const NoteFindings = z.object({
  mobilityLimitation: criterion,
  caneWalkerInsufficient: criterion,
  homeAccess: criterion,
  willUseRegularly: criterion,
  selfPropelOrCaregiver: criterion,
});
export type NoteFindings = z.infer<typeof NoteFindings>;

export const NOTE_CRITERIA = [
  "mobilityLimitation",
  "caneWalkerInsufficient",
  "homeAccess",
  "willUseRegularly",
  "selfPropelOrCaregiver",
] as const;
export type NoteCriterion = (typeof NOTE_CRITERIA)[number];
