/**
 * Gemini reads a call transcript or a faxed document into the fixed fields in
 * core/facts. It reports; it does not decide. The prompts say so, the schema
 * enforces the shape, and the engine parses the answer again before it becomes
 * an event. Whether a supplier qualifies or an order passes is decided later,
 * in code, from these fields.
 */
import { NoteFindings, OrderFields, PatientCallFacts, PcpCallFacts, SupplierCallFacts } from "@/core/facts";
import type { Extractor } from "@/engine/ports";
import { GeminiClient, type Part } from "./client";

const RULES = `Rules:
- The transcript comes from speech-to-text and may contain misheard words, spelled-out numbers and digits split by spaces. Read it for meaning.
- Report only what the other party actually said in this transcript. Do not use outside knowledge.
- If something was not clearly stated, answer "unknown" (or null for free-text and number fields). "I'd have to check" is unknown, not yes.
- Never infer a yes from politeness, from silence, or from the caller's question. Only an explicit answer counts.
- Lines starting "Agent:" are our AI assistant speaking. Its statements are not facts about the other party.
- summary: one short sentence (at most 15 words) of what they said, in plain English. No names of our staff.`;

const SUPPLIER = `You read the transcript of a phone call between our AI assistant and a medical equipment supplier, about a standard manual wheelchair (Medicare billing code K0001) for a patient.
Fields:
- contactName: the first name the supplier's staff gave, or null.
- acceptingNewMedicare: are they taking new Medicare patients?
- stocksK0001: do they have a K0001 standard manual wheelchair available? If they said they are out of it, "no".
- offeredHcpcs: the billing code of the chair they said they would actually supply, only if they named or clearly confirmed one; else null. Speech-to-text often garbles codes: "k 0 0 1", "K zero zero zero one", "case as a 1" or "k z o z 1" echoing the K0001 the caller asked about all mean "K0001". Report a different code (for example "K0003") only when they clearly propose a different chair.
- servesPatientZip: do they deliver to the patient's ZIP code?
- acceptsAssignment: do they accept Medicare assignment, that is, take Medicare's approved amount as payment in full so the patient owes only her 20%? "yes" only if they say they accept assignment or are a participating supplier. "We take Medicare" or "we bill Medicare" does not answer this: non-participating suppliers also take Medicare patients, so that is "unknown". "Non-participating" or "patient pays up front" means "no".
- deliveryBusinessDays: how many business days to deliver once they have the order, as a whole number, or null.
- orderPacketReceived: on a follow-up call, did they confirm they received our order packet?
- deliveryDate: a delivery date they committed to, as YYYY-MM-DD, or null. Use the reference date given to resolve weekday names.
- delivered: did they say the wheelchair has been delivered ("yes") or that a delivery that was due did not happen ("no")? On a call that only schedules a future delivery, "unknown".`;

const PCP = `You read the transcript of a phone call between our AI assistant and a doctor's office, about the doctor's written order for a patient's wheelchair.
Fields:
- contactName: the first name of the office staff member who handles the order, or null.
- faxNumber: the fax number they gave for sending the order, formatted as spoken (for example "(312) 555-0199"), or null.
- verbalOrderInChart: did they confirm the doctor's verbal order is in the patient's chart?
- packetReceived: did they confirm they have our order paperwork? "We never got it" is "no".
- promisedBusinessDays: how many business days until they said the signed order will come back, as a whole number ("by tomorrow" is 1), or null.`;

const PATIENT = `You read the transcript of a phone call between our AI assistant and a patient (or her family) about her wheelchair.
Fields:
- weightUnder250Lb: did she say she weighs under 250 pounds? "A bit over that" is "no".
- canSelfPropelOrHasCaregiver: can she push the wheelchair herself, or is someone available to help her?
- homeAccessOk: did she say there is room at home to use a wheelchair?
- deductibleMet: did she say she has already paid this year's Medicare Part B deductible? "I don't know" is "unknown".
- delivered: did she say the wheelchair has arrived?`;

const ORDER = `You read a faxed Standard Written Order for medical equipment, as an image of the page.
Fields:
- beneficiaryName: the patient's name as written, or null.
- mbi: the patient's Medicare Beneficiary Identifier if present, or null.
- orderDate: the order date as YYYY-MM-DD, or null if blank.
- itemDescription: the equipment description as written, or null.
- hcpcs: the billing code as written (for example "K0001"), or null.
- quantity: the quantity as a number, or null.
- practitionerName and practitionerNpi: as written, or null.
- signature: look at the signature area. "handwritten" for an ink signature, "electronic" for an e-signature notation, "stamp" for a rubber stamp, "none" if the signature area is blank.
- signatureDate: the date next to the signature as YYYY-MM-DD, or null.
Report what is on the page, even if it looks wrong. Do not correct it.`;

const NOTE = `You read a doctor's visit note, as an image of the page, and report whether it documents each Medicare coverage criterion for a manual wheelchair.
For each criterion give status "yes" only if the note explicitly documents it, and quote the supporting sentence as evidence. Otherwise status "unknown" and evidence null. Use "no" only if the note says the opposite.
- mobilityLimitation: a mobility limitation that impairs daily activities (toileting, dressing, bathing, meals) in the home.
- caneWalkerInsufficient: why a cane or walker is not enough.
- homeAccess: the home has room and access to use a wheelchair.
- willUseRegularly: the patient will use the wheelchair regularly at home.
- selfPropelOrCaregiver: the patient can self-propel, or has a caregiver available and willing to help.`;

/** What a received document looks like when it reaches the extractor. */
export interface DocumentContent {
  /** The page as a PDF, base64. What a fax provider would hand us. */
  pdfBase64?: string;
  /** Typed text, for documents that never were paper (e-sign). */
  text?: string;
}

export class GeminiExtractor implements Extractor {
  readonly name: string;
  constructor(private readonly client: GeminiClient) {
    this.name = client.model;
  }

  async call(input: Parameters<Extractor["call"]>[0]) {
    const { party } = input;
    const [system, schema] =
      party.kind === "supplier" ? [SUPPLIER, SupplierCallFacts] : party.kind === "pcp" ? [PCP, PcpCallFacts] : [PATIENT, PatientCallFacts];
    // Context the model needs to resolve "Friday" into a date. Never the ground truth.
    const context = `Purpose of the call: ${input.purpose}.${input.now ? ` Reference date (today on the call): ${input.now.slice(0, 10)}.` : ""}`;
    return this.client.generate({
      system: `${system}\n\n${RULES}`,
      parts: [{ text: `${context}\n\nTranscript:\n${input.transcript}` }],
      schema,
    });
  }

  async document(input: Parameters<Extractor["document"]>[0]) {
    const content = input.content as DocumentContent;
    const parts: Part[] = content.pdfBase64
      ? [{ inlineData: { mimeType: "application/pdf", data: content.pdfBase64 } }]
      : [{ text: content.text ?? "" }];
    return input.kind === "signed_order"
      ? this.client.generate({ system: ORDER, parts, schema: OrderFields })
      : this.client.generate({ system: NOTE, parts, schema: NoteFindings });
  }
}
