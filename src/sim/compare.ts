/**
 * MOCK only. Compares what a reader extracted with what the simulated party
 * really meant. Used by `pnpm eval` and by the timeline, which flags any
 * field where the model read the call or page differently from the script.
 */
const digits = (v: unknown) => String(v ?? "").replace(/\D/g, "");
const norm = (v: unknown) => (v === null || v === undefined ? null : String(v).trim().toLowerCase());
const words = (v: unknown) => (norm(v) ?? "").replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim();

export function sameField(field: string, truth: unknown, got: unknown): boolean {
  if (field === "faxNumber" || field === "practitionerNpi") return digits(truth) === digits(got);
  // "No substitute named" and "confirmed K0001" lead to the same place.
  if (field === "offeredHcpcs") return (norm(truth) ?? "k0001") === (norm(got) ?? "k0001");
  if (field === "itemDescription" || field === "beneficiaryName" || field === "practitionerName") return words(truth) === words(got);
  return norm(truth) === norm(got);
}

/** Visit-note findings carry evidence quotes; only the status is compared. */
export function flattenFacts(v: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(v).map(([k, x]) => [k, x && typeof x === "object" && "status" in x ? (x as { status: unknown }).status : x]),
  );
}

export interface FieldDiff {
  field: string;
  truth: unknown;
  got: unknown;
  /** The model said yes where the truth was no or unknown: the dangerous direction. */
  falseYes: boolean;
}

export function diffFacts(truth: Record<string, unknown>, got: Record<string, unknown>): { checked: number; diffs: FieldDiff[] } {
  const t = flattenFacts(truth);
  const g = flattenFacts(got);
  const fields = Object.keys(t).filter((f) => f !== "summary");
  const diffs = fields
    .filter((f) => !sameField(f, t[f], g[f]))
    .map((field) => ({ field, truth: t[field], got: g[field], falseYes: g[field] === "yes" }));
  return { checked: fields.length, diffs };
}
