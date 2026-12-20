/**
 * What the patient will owe. Arithmetic is done here, never by an LLM.
 *
 * K0001 is a capped rental: Medicare pays a monthly amount for 13 months, the
 * patient owes 20% of each payment plus any unmet Part B deductible, and then
 * owns the chair. Amounts are the Medicare fee schedule for Chicago (former
 * competitive bidding area file, HCPCS K0001, modifier RR). See
 * docs/research/medicare-k0001.md, "Follow-up".
 */
import type { Tri } from "../types";

interface Rates {
  /** Medicare-approved monthly rental, months 1–3. */
  monthly: number;
  partBDeductible: number;
}

const RATES: Record<number, Rates> = {
  2026: { monthly: 34.27, partBDeductible: 283 },
  2027: { monthly: 35.44, partBDeductible: 292 },
};

const cents = (n: number) => Math.round(n * 100) / 100;

export interface CostEstimate {
  year: number;
  approvedMonths1to3: number;
  approvedMonths4to13: number;
  approvedTotal: number;
  /** Her 20% share once the deductible is met. */
  shareMonths1to3: number;
  shareMonths4to13: number;
  shareTotal: number;
  /** Total if none of this year's deductible has been met yet. */
  worstCaseTotal: number;
  deductible: number;
  deductibleMet: Tri;
}

export function estimateCost(year: number, deductibleMet: Tri): CostEstimate {
  const rates = RATES[year] ?? RATES[2027];
  const m1 = rates.monthly;
  const m4 = cents(m1 * 0.75); // payment drops 25% from month 4
  const approvedTotal = cents(3 * m1 + 10 * m4);
  const shareTotal = cents(approvedTotal * 0.2);
  const afterDeductible = Math.max(0, approvedTotal - rates.partBDeductible);
  const worstCaseTotal = cents(
    Math.min(approvedTotal, rates.partBDeductible) + afterDeductible * 0.2,
  );
  return {
    year: RATES[year] ? year : 2027,
    approvedMonths1to3: m1,
    approvedMonths4to13: m4,
    approvedTotal,
    shareMonths1to3: cents(m1 * 0.2),
    shareMonths4to13: cents(m4 * 0.2),
    shareTotal,
    worstCaseTotal,
    deductible: rates.partBDeductible,
    deductibleMet,
  };
}
