/**
 * Supplier rules: who to call first, who qualifies, who is primary and backup.
 * Plain code. The LLM supplies facts from the call; these functions judge them.
 */
import type { SupplierCallFacts } from "../facts";
import { HCPCS, type SupplierState } from "../types";

/**
 * Approximate ZIP centroids. The directory gives addresses only, and the brief
 * says addresses tell us "who's plausibly in range", so distance is the one
 * signal we may use to order the calls.
 */
const ZIP_CENTROIDS: Record<string, [number, number]> = {
  "60625": [41.971, -87.702],
  "60614": [41.922, -87.653],
  "60654": [41.892, -87.635],
  "60618": [41.946, -87.704],
  "60640": [41.972, -87.663],
  "60605": [41.867, -87.62],
  "60608": [41.851, -87.67],
  "60657": [41.94, -87.653],
  "60714": [42.031, -87.811],
  "60201": [42.056, -87.697],
};

export function distanceKm(zipA: string, zipB: string): number {
  const a = ZIP_CENTROIDS[zipA];
  const b = ZIP_CENTROIDS[zipB];
  if (!a || !b) return 99;
  const rad = Math.PI / 180;
  const dLat = (b[0] - a[0]) * rad;
  const dLon = (b[1] - a[1]) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * 6371 * Math.asin(Math.sqrt(h)) * 10) / 10;
}

export type Verdict =
  | { status: "qualified" }
  | { status: "disqualified"; reason: string }
  | { status: "incomplete"; missing: string[] };

/**
 * A supplier qualifies only on four explicit yeses. Any explicit no
 * disqualifies. Anything left unknown means another call, not a guess.
 */
export function judgeSupplier(facts: Partial<SupplierCallFacts>): Verdict {
  if (facts.acceptingNewMedicare === "no")
    return { status: "disqualified", reason: "Not taking new Medicare patients" };
  if (facts.offeredHcpcs && facts.offeredHcpcs.toUpperCase() !== HCPCS)
    return {
      status: "disqualified",
      reason: `Offered ${facts.offeredHcpcs.toUpperCase()} instead of ${HCPCS}: a different code changes the Medicare rules and would not match the order`,
    };
  if (facts.stocksK0001 === "no")
    return { status: "disqualified", reason: `No ${HCPCS} in stock` };
  if (facts.servesPatientZip === "no")
    return { status: "disqualified", reason: "Does not deliver to the patient's area" };
  if (facts.acceptsAssignment === "no")
    return {
      status: "disqualified",
      reason: "Does not accept Medicare assignment, so the patient could be charged full price",
    };

  const missing: string[] = [];
  if (facts.acceptingNewMedicare !== "yes") missing.push("acceptingNewMedicare");
  if (facts.stocksK0001 !== "yes") missing.push("stocksK0001");
  if (facts.servesPatientZip !== "yes") missing.push("servesPatientZip");
  if (facts.acceptsAssignment !== "yes") missing.push("acceptsAssignment");
  if (facts.deliveryBusinessDays == null) missing.push("deliveryBusinessDays");
  return missing.length ? { status: "incomplete", missing } : { status: "qualified" };
}

/** Fastest delivery first, then nearest. */
export function rankQualified(suppliers: SupplierState[]): SupplierState[] {
  return suppliers
    .filter((s) => s.status === "qualified")
    .sort(
      (a, b) =>
        (a.facts.deliveryBusinessDays ?? 99) - (b.facts.deliveryBusinessDays ?? 99) ||
        a.distanceKm - b.distanceKm ||
        a.id.localeCompare(b.id),
    );
}
