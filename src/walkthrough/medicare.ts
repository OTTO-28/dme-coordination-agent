/**
 * The Medicare rules this case rests on, as one page to remember: 6, 5, 4, 13, 1.
 * Amounts come from the same function that works out what she is told; the
 * wording is a plain reading of docs/research/medicare-k0001.md.
 */
import { NOTE_CRITERIA } from "@/core/facts";
import { estimateCost } from "@/core/rules/cost";
import { CRITERION_SHORT } from "@/ui/describe";

const cost = estimateCost(2027, "unknown");
const usd = (n: number) => `$${n.toFixed(2)}`;

export interface Rule {
  id: string;
  n: number;
  name: string;
  /** What the number counts. */
  counts: string;
  items: { head: string; note?: string }[];
  why: string;
  agent: string;
  ask: { q: string; a: string };
  source: string;
}

export const RULES: Rule[] = [
  {
    id: "order",
    n: 6,
    name: "The written order",
    counts: "things on the page",
    items: [
      { head: "Who", note: "her name or Medicare number" },
      { head: "What", note: "a description or a code" },
      { head: "How many", note: "quantity, if it applies" },
      { head: "When", note: "the order date" },
      { head: "Which doctor", note: "name or NPI, the doctor's ID number" },
      { head: "Signed", note: "by hand or electronically, not a stamp" },
    ],
    why: "It is the proof that a doctor ordered this item for this person. A spoken yes is not enough for Medicare to pay.",
    agent: "Faxes the office a filled-in order to sign, then checks all six on the page that comes back. If one is wrong, the office is sent that exact correction. After two rounds a person is asked.",
    ask: { q: "Must it be signed before the chair is delivered?", a: "Not for a K0001. Medicare needs it before the supplier sends the claim. The agent waits for it anyway, so nobody delivers a chair that cannot be billed." },
    source: "42 CFR 410.38(d)(1)",
  },
  {
    id: "note",
    n: 5,
    name: "The visit note",
    counts: "reasons she needs it",
    items: NOTE_CRITERIA.map((c) => ({ head: CRITERION_SHORT[c] })),
    why: "The order says what the doctor wants. The note shows why. It has to come from her medical record; a form or a letter written for the claim is not enough by itself.",
    agent: "Asks for the note together with the order and looks for all five. “Not mentioned” counts as missing, and the office is asked for it.",
    ask: { q: "Where do these claims usually fail?", a: "Here, not on the order. In one Medicare contractor's review (July to September 2026) about a third of standard wheelchair claims failed, and the top reasons were all gaps in the record. Medicare also asks that she has not said she is unwilling to use the chair; the agent does not check that yet." },
    source: "LCD L33788; CGS review, Jul–Sep 2026",
  },
  {
    id: "supplier",
    n: 4,
    name: "The supplier",
    counts: "clear yeses",
    items: [
      { head: "Takes new Medicare patients" },
      { head: "Has a K0001 in stock" },
      { head: "Delivers to her ZIP" },
      { head: "Accepts assignment", note: "Medicare's price is the full price, for all 13 months" },
    ],
    why: "The first three are practical. The fourth protects her: without it the supplier can charge more than Medicare's price and ask her to pay it all up front. There is no cap for equipment.",
    agent: "Asks all four, and how many days delivery takes. One no rules the supplier out. A vague answer means another call, three at most.",
    ask: { q: "Is “non-participating” a no?", a: "No. It means the supplier has not promised to always accept Medicare's price. It can still accept it for her, so the agent asks about this order." },
    source: "medicare.gov; CMS letter on DME, Aug 2022",
  },
  {
    id: "cost",
    n: 13,
    name: "What she pays",
    counts: "months of rent, then it is hers",
    items: [
      { head: `${usd(cost.shareMonths1to3)} a month`, note: "months 1 to 3" },
      { head: `${usd(cost.shareMonths4to13)} a month`, note: "months 4 to 13" },
      { head: `${usd(cost.shareTotal)} in all`, note: "her 20% share" },
      { head: `$${cost.deductible} deductible first`, note: "if she has not met it this year" },
    ],
    why: "Medicare rents this chair rather than buying it. It pays 80% of its own price and she pays 20%, because she has no extra insurance.",
    agent: "Works the figures out in code from Medicare's 2027 price list for Chicago. A model may reword the text to her, but the text is dropped if a figure changes.",
    ask: { q: "What is the most she could pay?", a: `${usd(cost.worstCaseTotal)}, if none of her 2027 deductible is met: the first $${cost.deductible} in full, then 20% of the rest.` },
    source: "CMS fee schedule, Jan 2027, Chicago",
  },
  {
    id: "code",
    n: 1,
    name: "The code",
    counts: "code from start to finish",
    items: [
      { head: "K0001", note: "on the order, the chair and the claim" },
      { head: "Up to 250 lb", note: "over that, it is a different chair" },
      { head: "No prior approval", note: "Medicare need not say yes first" },
      { head: "No visit deadline", note: "but the record must still show the need" },
    ],
    why: "The code decides which rules apply. K0001 has the lightest ones, and the other standard codes do not share them.",
    agent: "Rules out a supplier that offers another code, sends back an order with the wrong one, and asks a person if she weighs over 250 lb.",
    ask: { q: "Why not take the lighter chair a supplier offers?", a: "K0002 to K0007 need a visit within the six months before the order, and the written order before delivery. Delivered too early, Medicare will not pay, even if the order comes later." },
    source: "CMS face-to-face list, 28 Oct 2026",
  },
];
