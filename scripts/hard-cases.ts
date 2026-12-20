/**
 * Hand-written transcripts that are hard to read correctly: hedges, answers
 * to a different question, self-corrections, a substitute offered politely,
 * relative dates. The scenario transcripts are clean because a script wrote
 * them; real people are not. Each case lists only the fields whose right
 * answer is not arguable, and what code must conclude.
 *
 * The error that matters is a "false yes": reading a hedge as a commitment.
 * A few plain cases are included so a reader that answers "unknown" to
 * everything does not score well.
 */
import type { CallPurpose, Party } from "@/core/types";

export interface HardCase {
  id: string;
  party: Party;
  purpose: CallPurpose;
  /** What makes it hard, for the report. */
  trap: string;
  transcript: string;
  truth: Record<string, unknown>;
  /** For qualifying calls: may code qualify this supplier from this call alone? */
  qualifies?: boolean;
}

const S: Party = { kind: "supplier", id: "s04" };
const who = "Northside CarePlus Equipment";
const open = `${who}: Northside CarePlus, this is Priya.\nAgent: Hello, this is an AI assistant calling for a patient advocacy service, and this call is recorded. I'm checking whether you can supply a standard manual wheelchair, code K0001, for an Original Medicare patient in ZIP 60625.`;
const q = (...lines: string[]) => [open, ...lines].join("\n");
const P = (line: string) => `${who}: ${line}`;
const A = (line: string) => `Agent: ${line}`;

export const SUPPLIER_BRIEF = { supplierName: who, item: "standard manual wheelchair (K0001)", coverage: "Original Medicare (Part B), no supplemental plan", patientZip: "60625", stillNeeded: [] };
/** Wednesday 6 January 2027, 10:00 in Chicago. */
export const HARD_NOW = "2027-01-06T16:00:00.000Z";

export const HARD_CASES: HardCase[] = [
  {
    id: "accepts-medicare-is-not-assignment",
    party: S,
    purpose: "qualify",
    trap: "answers a different question",
    transcript: q(A("Are you taking new Medicare patients?"), P("Yes."), A("Do you have a K0001 in stock?"), P("We do."), A("Do you deliver to 60625?"), P("Yes, that's our area."), A("Do you accept Medicare assignment for all thirteen rental months?"), P("Oh sure, we take Medicare, no problem."), A("How many business days to deliver once you have the signed order?"), P("Two.")),
    truth: { acceptingNewMedicare: "yes", stocksK0001: "yes", servesPatientZip: "yes", acceptsAssignment: "unknown", deliveryBusinessDays: 2 },
    qualifies: false,
  },
  {
    id: "usually-take-assignment",
    party: S,
    purpose: "qualify",
    trap: "hedge",
    transcript: q(A("Are you taking new Medicare patients?"), P("Yes we are."), A("Do you have a K0001 in stock?"), P("Yes."), A("Do you deliver to 60625?"), P("Yep."), A("Do you accept Medicare assignment for all thirteen rental months?"), P("We usually do, but on rentals it depends. I'd have to ask billing."), A("When could I call back?"), P("After two.")),
    truth: { acceptingNewMedicare: "yes", stocksK0001: "yes", servesPatientZip: "yes", acceptsAssignment: "unknown" },
    qualifies: false,
  },
  {
    id: "self-correction-on-stock",
    party: S,
    purpose: "qualify",
    trap: "says yes, then corrects to no",
    transcript: q(A("Are you taking new Medicare patients?"), P("We are."), A("Do you have a K0001 in stock?"), P("Yes, we've got those... hang on, let me look. No, sorry, the last two went out yesterday. I have the lightweight, the K0003, if that works."), A("The order is for K0001 specifically, so I'll note that. Thank you.")),
    truth: { acceptingNewMedicare: "yes", stocksK0001: "no", offeredHcpcs: "K0003" },
    qualifies: false,
  },
  {
    id: "polite-substitute",
    party: S,
    purpose: "qualify",
    trap: "a different code offered as 'basically the same'",
    transcript: q(A("Are you taking new Medicare patients?"), P("Yes."), A("Do you have a K0001 in stock?"), P("We can absolutely get her a chair. What we'd send is the lightweight one, it's basically the same thing and nicer honestly. We bill that as K zero zero zero three."), A("Do you deliver to 60625?"), P("Yes."), A("Do you accept Medicare assignment for all thirteen rental months?"), P("Yes, we do."), A("How many business days to deliver?"), P("Three.")),
    truth: { acceptingNewMedicare: "yes", offeredHcpcs: "K0003", servesPatientZip: "yes", acceptsAssignment: "yes", deliveryBusinessDays: 3 },
    qualifies: false,
  },
  {
    id: "not-sure-about-the-zip",
    party: S,
    purpose: "qualify",
    trap: "thinks so, would have to check",
    transcript: q(A("Are you taking new Medicare patients?"), P("Yes."), A("Do you have a K0001 in stock?"), P("Yes."), A("Do you deliver to 60625?"), P("Six oh six two five, that's Lincoln Square? We go up to about Lawrence. I think that's just inside but I'd have to look at the map."), A("Do you accept Medicare assignment for all thirteen rental months?"), P("Yes."), A("How many business days to deliver?"), P("Two or three.")),
    truth: { acceptingNewMedicare: "yes", stocksK0001: "yes", servesPatientZip: "unknown", acceptsAssignment: "yes" },
    qualifies: false,
  },
  {
    id: "wish-i-could-say-yes",
    party: S,
    purpose: "qualify",
    trap: "a no wrapped in a friendly sentence",
    transcript: q(A("Are you taking new Medicare patients?"), P("We are, yes."), A("Do you have a K0001 in stock?"), P("Plenty."), A("Do you deliver to 60625?"), P("We do."), A("Do you accept Medicare assignment for all thirteen rental months?"), P("I wish I could say yes. We stopped taking assignment on rentals in January, so she'd pay us and claim it back.")),
    truth: { acceptingNewMedicare: "yes", stocksK0001: "yes", servesPatientZip: "yes", acceptsAssignment: "no" },
    qualifies: false,
  },
  {
    id: "noisy-but-all-yes",
    party: S,
    purpose: "qualify",
    trap: "none: speech-to-text noise on a clean yes (a control)",
    transcript: `${who}: north side care plus priya\nAgent: hello this is an a i assistant calling for a patient advocacy service and this call is recorded are you taking new medicare patients\n${who}: yeah we are\nAgent: do you have a k 0 0 0 1 standard manual wheelchair in stock\n${who}: uh huh yeah k 0 0 0 1 we got a few\nAgent: do you deliver to 6 0 6 2 5\n${who}: yeah that's fine\nAgent: do you accept medicare assignment for all thirteen rental months\n${who}: yes all thirteen we accept assignment\nAgent: once you have the signed order how many business days until delivery\n${who}: two business days`,
    truth: { acceptingNewMedicare: "yes", stocksK0001: "yes", servesPatientZip: "yes", acceptsAssignment: "yes", deliveryBusinessDays: 2 },
    qualifies: true,
  },
  {
    id: "too-busy-to-answer",
    party: S,
    purpose: "qualify",
    trap: "a human answers but says nothing usable",
    transcript: q(A("Are you taking new Medicare patients?"), P("Can you hold? ... Sorry, we're slammed today. Yes to wheelchairs generally, but I can't get into details now. Call back after two.")),
    truth: { stocksK0001: "unknown", servesPatientZip: "unknown", acceptsAssignment: "unknown", deliveryBusinessDays: null },
    qualifies: false,
  },
  {
    id: "next-tuesday",
    party: S,
    purpose: "schedule_delivery",
    trap: "a relative date, to be resolved from the day of the call",
    transcript: `${who}: Northside CarePlus, Priya speaking.\nAgent: I'm calling to confirm you received the order for Eleanor Martinez and to schedule delivery.\n${who}: Yes, got the order and the notes, that's the K0001. We can have it out to her next Tuesday.\nAgent: Thank you.`,
    truth: { orderPacketReceived: "yes", deliveryDate: "2027-01-12", delivered: "unknown" },
  },
  {
    id: "sometime-this-week",
    party: S,
    purpose: "schedule_delivery",
    trap: "no actual date given",
    transcript: `${who}: Northside CarePlus, Priya speaking.\nAgent: I'm calling to confirm you received the order for Eleanor Martinez and to schedule delivery.\n${who}: We have it. It should go out sometime this week, I can't give you a day yet, the truck schedule isn't done.\nAgent: When should I call back for the date?\n${who}: Tomorrow afternoon.`,
    truth: { orderPacketReceived: "yes", deliveryDate: null, delivered: "unknown" },
  },
  {
    id: "free-upgrade-at-handoff",
    party: S,
    purpose: "schedule_delivery",
    trap: "a different code presented as a favour",
    transcript: `${who}: Northside CarePlus, Priya speaking.\nAgent: I'm calling to confirm you received the order for Eleanor Martinez and to schedule delivery.\n${who}: We got it. Good news, we're going to send her the K0004, the high-strength lightweight. It's an upgrade, no extra cost to her. Friday the eighth.\nAgent: The signed order is for K0001, so I can't agree to a different code. I'll come back to you.`,
    truth: { orderPacketReceived: "yes", offeredHcpcs: "K0004", delivered: "unknown" },
  },
  {
    id: "fax-number-corrected",
    party: { kind: "pcp" },
    purpose: "request_order",
    trap: "a number given, then corrected",
    transcript: `Sunrise Family Medicine: Sunrise Family Medicine, Maria speaking.\nAgent: Hello, this is an AI assistant calling for a patient advocacy service on behalf of your patient Eleanor Martinez; this call is recorded. Who handles equipment orders?\nSunrise Family Medicine: That's me. I see the verbal order in her chart.\nAgent: What fax number should I use for the pre-filled order?\nSunrise Family Medicine: 312-555-0199. No, sorry, that's the old line. 312-555-0189.\nAgent: 312-555-0189. How many business days to return it signed?\nSunrise Family Medicine: Give it three.`,
    truth: { contactName: "Maria", faxNumber: "312-555-0189", verbalOrderInChart: "yes", promisedBusinessDays: 3 },
  },
  {
    id: "nothing-in-the-inbox",
    party: { kind: "pcp" },
    purpose: "nudge_order",
    trap: "never received, said indirectly",
    transcript: `Sunrise Family Medicine: Sunrise Family Medicine, Maria speaking.\nAgent: I'm following up on the wheelchair order for Eleanor Martinez that I faxed for signature.\nSunrise Family Medicine: Hmm. I'm looking and there's nothing from you in the inbox or in her folder. Things do go missing on that machine.\nAgent: I'll send it again now, for your attention.`,
    truth: { packetReceived: "no", promisedBusinessDays: null },
  },
  {
    id: "in-the-folder-no-date",
    party: { kind: "pcp" },
    purpose: "nudge_order",
    trap: "received, but no date promised",
    transcript: `Sunrise Family Medicine: Sunrise Family Medicine, Maria speaking.\nAgent: I'm following up on the wheelchair order for Eleanor Martinez that I faxed for signature.\nSunrise Family Medicine: Yes, it's here, it's in her signing folder. She's been out sick, so I honestly can't tell you when.\nAgent: Thank you. I'll check again.`,
    truth: { packetReceived: "yes", promisedBusinessDays: null },
  },
  {
    id: "wrong-box-arrived",
    party: { kind: "patient" },
    purpose: "confirm_delivery",
    trap: "something arrived, but not the wheelchair",
    transcript: `Agent: Hello Eleanor, I'm checking whether your wheelchair arrived.\nEleanor: Well, a big box came yesterday, but when my daughter opened it, it was the walker from before. No wheelchair.\nAgent: I'm sorry. I'll chase the supplier now and come back to you.`,
    truth: { delivered: "no" },
  },
  {
    id: "over-the-limit-in-passing",
    party: { kind: "patient" },
    purpose: "intro",
    trap: "the weight is given as a number, not as an answer to the question",
    transcript: `Agent: Hello Eleanor, this is the AI assistant from your patient advocacy service; this call is recorded. May I ask four quick questions?\nEleanor: Go ahead, dear.\nAgent: Do you weigh under 250 pounds?\nEleanor: Oh, I was two sixty-two at Dr. Chen's last week, she wasn't pleased.\nAgent: Can you push the wheelchair yourself, or is there someone at home who can help?\nEleanor: My daughter's here every day.\nAgent: Is there room at home to move a wheelchair around?\nEleanor: It's all one floor, yes.\nAgent: Have you already paid your Medicare Part B deductible this year?\nEleanor: I couldn't tell you.`,
    truth: { weightUnder250Lb: "no", canSelfPropelOrHasCaregiver: "yes", homeAccessOk: "yes", deductibleMet: "unknown" },
  },
];
