/** The scenarios the walkthrough plays: the plain run, then one per failure mode in the brief. */
export const RUN_NAMES = ["baseline", "requestFallsInAHole", "supplierGoesSilent", "orderWrongCode", "patientGoesQuiet", "noSupplierCanServe"] as const;
export type RunName = (typeof RUN_NAMES)[number];
