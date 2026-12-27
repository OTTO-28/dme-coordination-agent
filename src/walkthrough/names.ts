/** The scenarios the walkthrough plays: the plain run, then one per failure mode in the brief. */
export const RUN_NAMES = ["baseline", "requestFallsInAHole", "supplierGoesSilent", "orderWrongCode", "patientGoesQuiet", "noSupplierCanServe"] as const;
export type RunName = (typeof RUN_NAMES)[number];

/** The faxes the walkthrough shows, and the run and document each one is taken from. */
export const FAX_SAMPLES = [
  { id: "request", run: "baseline", kind: "order_request" },
  { id: "order", run: "baseline", kind: "signed_order" },
  { id: "note", run: "baseline", kind: "visit_note" },
  { id: "stamped", run: "orderStampedThenStillWrong", kind: "signed_order" },
  { id: "correction", run: "orderStampedThenStillWrong", kind: "order_correction" },
  { id: "handoff", run: "baseline", kind: "supplier_handoff" },
] as const;
export type FaxId = (typeof FAX_SAMPLES)[number]["id"];
export interface FaxSample {
  id: FaxId;
  direction: "in" | "out";
  at: string;
  content: Record<string, unknown>;
}
