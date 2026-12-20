/**
 * MOCK. Hidden behaviours for the counterparties. The baseline is a realistic
 * mix; each named scenario turns on one failure mode from the brief.
 */
import type { PatientPersona, PcpPersona, SupplierPersona, WorldConfig } from "./world";

const good = (contactName: string, deliveryDays: number, extra: Partial<SupplierPersona> = {}): SupplierPersona => ({
  contactName,
  pickup: ["human"],
  acceptingNew: true,
  hasK0001: true,
  servesZip: true,
  acceptsAssignment: true,
  deliveryDays,
  afterHandoff: "delivers",
  ...extra,
});

/** Listed nearest-first from Eleanor's ZIP, which is the order they get called. */
const SUPPLIERS: Record<string, SupplierPersona> = {
  s03: good("Marcus", 3, { pickup: ["voicemail", "human"] }), // Prairie State: voicemail first
  s09: good("Dana", 2, { acceptingNew: false }), // Belmont: not taking new Medicare patients
  s04: good("Priya", 2), // Northside CarePlus: the good one
  s07: good("Tom", 2, { hasK0001: false, offersInstead: "K0003" }), // Halsted: offers a different code
  s01: good("Lena", 2, { pickup: ["no_answer"] }), // Lakeshore: never picks up
  s10: good("Greg", 1, { acceptsAssignment: false }), // Lincoln Park: fast, but no assignment
  s12: good("Ruth", 2, { servesZip: false }), // Evanston: out of area
  s02: good("Andre", 4, { vagueOnFirstCall: true }), // Windy City: must check with billing
  s08: good("Sam", 5), // Midwest Mobility
  s05: good("Ines", 3, { hasK0001: false }), // ChicagoLand: out of stock
  s11: good("Omar", 4), // South Loop
  s06: good("Bea", 6), // Roosevelt
};

const PCP: PcpPersona = {
  contactName: "Maria",
  faxNumber: "(312) 555-0199",
  pickup: ["human"],
  promisedDays: 2,
  actualDays: 2,
  lostPackets: 0,
  orderDefects: [[]],
  noteMissing: [[]],
};

const PATIENT: PatientPersona = {
  pickup: ["human"],
  weightUnder250: true,
  canSelfPropelOrHasCaregiver: true,
  homeAccessOk: true,
  deductibleMet: null,
};

type Overrides = { suppliers?: Record<string, Partial<SupplierPersona>>; pcp?: Partial<PcpPersona>; patient?: Partial<PatientPersona> };

export function scenario(o: Overrides = {}): WorldConfig {
  const suppliers = structuredClone(SUPPLIERS);
  for (const [id, patch] of Object.entries(o.suppliers ?? {})) Object.assign(suppliers[id], patch);
  return { suppliers, pcp: { ...PCP, ...o.pcp }, patient: { ...PATIENT, ...o.patient } };
}

const everySupplier = (patch: Partial<SupplierPersona>) => Object.fromEntries(Object.keys(SUPPLIERS).map((id) => [id, patch]));

/** The failure modes from the brief, one switch each. */
export const SCENARIOS = {
  baseline: () => scenario(),
  /** "A supplier says yes, then goes silent." */
  supplierGoesSilent: () => scenario({ suppliers: { s04: { afterHandoff: "no_show" } } }),
  supplierSilentAtHandoff: () => scenario({ suppliers: { s04: { afterHandoff: "silent_at_handoff" } } }),
  supplierSwapsCode: () => scenario({ suppliers: { s04: { afterHandoff: "swaps_code" } } }),
  supplierLateOnce: () => scenario({ suppliers: { s04: { afterHandoff: "late_once" } } }),
  /** "The supplier can't actually serve her": nobody can. */
  noSupplierCanServe: () => scenario({ suppliers: everySupplier({ acceptingNew: false }) }),
  /** "The request falls in a hole." */
  requestFallsInAHole: () => scenario({ pcp: { lostPackets: 1 } }),
  pcpNeverAnswers: () => scenario({ pcp: { pickup: ["no_answer"] } }),
  pcpKeepsLosingIt: () => scenario({ pcp: { lostPackets: 99 } }),
  /** "The order is wrong." */
  orderWrongCode: () => scenario({ pcp: { orderDefects: [["wrong_hcpcs"], []] } }),
  orderStampedThenStillWrong: () => scenario({ pcp: { orderDefects: [["stamped_signature"], ["missing_signature"], ["missing_signature"]] } }),
  noteMissingCriteria: () => scenario({ pcp: { noteMissing: [["caneWalkerInsufficient", "selfPropelOrCaregiver"], []] } }),
  /** "The patient goes quiet." */
  patientGoesQuiet: () => scenario({ patient: { pickup: ["no_answer"] } }),
  patientMissesFirstCall: () => scenario({ patient: { pickup: ["no_answer", "human"] } }),
  patientOverWeightLimit: () => scenario({ patient: { weightUnder250: false } }),
} satisfies Record<string, () => WorldConfig>;

/** How each scenario is presented in the demo, grouped by the brief's failure modes. */
export const SCENARIO_INFO: Record<keyof typeof SCENARIOS, { group: string; label: string; expect: string }> = {
  baseline: { group: "Baseline", label: "A realistic mix of suppliers", expect: "Delivered with no human involved." },
  supplierGoesSilent: { group: "A supplier says yes, then goes silent", label: "Misses the delivery date and stops answering", expect: "Fails over to the backup supplier and still delivers." },
  supplierSilentAtHandoff: { group: "A supplier says yes, then goes silent", label: "Stops answering once it has the order", expect: "Fails over to the backup supplier." },
  supplierLateOnce: { group: "A supplier says yes, then goes silent", label: "Late once, then gives a new date", expect: "Stays with the supplier and delivers on the new date." },
  supplierSwapsCode: { group: "A supplier says yes, then goes silent", label: "Tries to swap the billing code at hand-off", expect: "Drops the supplier before delivery; the backup delivers." },
  noSupplierCanServe: { group: "The supplier can't actually serve her", label: "No supplier is taking new Medicare patients", expect: "Escalates with every supplier's reason listed. The order still gets signed." },
  requestFallsInAHole: { group: "The request falls in a hole", label: "The office never got the first fax", expect: "Notices the missed date, resends to a named person, delivers." },
  pcpNeverAnswers: { group: "The request falls in a hole", label: "The office never picks up", expect: "Asks Eleanor to call her doctor, then escalates." },
  pcpKeepsLosingIt: { group: "The request falls in a hole", label: "The office loses it every time", expect: "Escalates after repeated missed dates." },
  orderWrongCode: { group: "The order is wrong", label: "Order comes back with the wrong billing code", expect: "Caught before any supplier sees it; corrected; delivered." },
  noteMissingCriteria: { group: "The order is wrong", label: "Visit note does not show medical need", expect: "Asks for the missing points; delivered." },
  orderStampedThenStillWrong: { group: "The order is wrong", label: "Stamped signature, then no signature", expect: "Escalates with the defects after two corrections." },
  patientGoesQuiet: { group: "The patient goes quiet", label: "Eleanor never answers", expect: "Escalates; supplier and order work still finish." },
  patientMissesFirstCall: { group: "The patient goes quiet", label: "Eleanor misses the first call", expect: "Texts her, calls again, delivers." },
  patientOverWeightLimit: { group: "Coverage would fail", label: "Eleanor says she is over 250 lb", expect: "Stops and asks a human: K0001 would be the wrong code." },
};
