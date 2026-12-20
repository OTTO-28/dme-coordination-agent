/**
 * MOCK. The simulated counterparties: twelve suppliers, the doctor's office
 * and the patient, each with a hidden behaviour.
 *
 * This is the scripted version: it returns a transcript plus the "truth" the
 * persona meant, so tests are fast and exact. The orchestrator never sees the
 * persona config. It only sees what a real system would see: whether someone
 * picked up, what was said, and which documents came back.
 */
import type { NoteCriterion, NoteFindings, OrderFields, PatientCallFacts, PcpCallFacts, SupplierCallFacts } from "@/core/facts";
import { NOTE_CRITERIA } from "@/core/facts";
import { addBusinessHours, endOfBusinessDay, formatDay, isoDate } from "@/core/time";
import { HCPCS, type CaseState, type Disposition, type Iso, type Party } from "@/core/types";
import type { CallOutcome, CallRequest, FaxRequest, FutureWorldEvent } from "@/engine/ports";

export type Pickup = "human" | "voicemail" | "no_answer";

/** What a supplier does once it has the order. */
export type AfterHandoff =
  | "delivers"
  | "silent_at_handoff" // said yes on the first call, never answers again
  | "no_show" // gives a date, does not deliver, does not answer
  | "late_once" // misses the date, gives a new one, then delivers
  | "swaps_code"; // tries to supply a different wheelchair code

export interface SupplierPersona {
  contactName: string;
  /** Who picks up on call 1, 2, 3… The last entry repeats. */
  pickup: Pickup[];
  acceptingNew: boolean;
  hasK0001: boolean;
  offersInstead?: string;
  servesZip: boolean;
  acceptsAssignment: boolean;
  deliveryDays: number;
  /** "I'd have to check with billing": leaves gaps on the first call. */
  vagueOnFirstCall?: boolean;
  afterHandoff: AfterHandoff;
}

export type SimOrderDefect = "wrong_hcpcs" | "missing_signature" | "stamped_signature" | "missing_order_date";

export interface PcpPersona {
  contactName: string;
  faxNumber: string;
  pickup: Pickup[];
  promisedDays: number;
  actualDays: number;
  /** How many of our first faxes vanish ("we never got it"). */
  lostPackets: number;
  /** Defects on the 1st, 2nd… set of paperwork returned. */
  orderDefects: SimOrderDefect[][];
  noteMissing: NoteCriterion[][];
}

export interface PatientPersona {
  pickup: Pickup[];
  weightUnder250: boolean;
  canSelfPropelOrHasCaregiver: boolean;
  homeAccessOk: boolean;
  deductibleMet: boolean | null;
}

export interface WorldConfig {
  suppliers: Record<string, SupplierPersona>;
  pcp: PcpPersona;
  patient: PatientPersona;
}

export interface WorldMemory {
  pcpFaxes: number;
  pcpReturns: number;
  pcpHasPacket: boolean;
  deliveries: Record<string, { date: string; happens: boolean }>;
}

/**
 * Who picks up when the agent calls a party:
 * - script: the scripted persona (instant, free, exact)
 * - ai_voice: an AI voice persona on a real Vapi voice call, briefed from the script
 * - browser: a person in a browser tab
 */
export type Answerer = "script" | "ai_voice" | "browser";

/** Switchboard key for a party: a supplier id, "pcp" or "patient". */
export const partyKey = (p: Party): string => (p.kind === "supplier" ? p.id : p.kind);

export interface World {
  /** Which named scenario this world was built from, for the UI. */
  scenario?: string;
  /** Unique per reset, so provider idempotency keys never collide across runs. */
  nonce?: string;
  /** Parties not listed are answered by the script. */
  switchboard?: Record<string, Answerer>;
  config: WorldConfig;
  memory: WorldMemory;
}

export const newWorld = (config: WorldConfig): World => ({
  config,
  memory: { pcpFaxes: 0, pcpReturns: 0, pcpHasPacket: false, deliveries: {} },
});

const nth = <T>(list: T[], i: number): T => list[Math.min(i, list.length - 1)];

/**
 * What the supplier holding the order has promised. Normally the script set
 * it when it answered the hand-off call. When a person answered that call in
 * the browser the script never ran, so fall back to the date the case
 * recorded: the world then honours what the person said, as that supplier's
 * persona would.
 */
function promisedDelivery(world: World, state: CaseState, id: string | undefined): { date: string; happens: boolean } | undefined {
  if (!id) return undefined;
  const scripted = world.memory.deliveries[id];
  if (scripted) return scripted;
  const date = state.handoff.supplierId === id ? state.handoff.deliveryDate : undefined;
  return date ? { date, happens: world.config.suppliers[id]?.afterHandoff === "delivers" } : undefined;
}
const yn = (b: boolean) => (b ? "yes" : "no") as "yes" | "no";
const script = (...lines: [string, string][]) => lines.map(([who, text]) => `${who}: ${text}`).join("\n");

function unanswered(pick: Exclude<Pickup, "human">, who: string): CallOutcome {
  const disposition: Disposition = pick;
  return {
    disposition,
    transcript:
      pick === "voicemail"
        ? script([who, "You've reached our voicemail. Please leave a message after the tone."], ["Agent", "(left a message with a callback number)"])
        : "(rang out, no answer)",
  };
}

// ── Calls ─────────────────────────────────────────────────────────────────

export function simulateCall(world: World, state: CaseState, req: CallRequest, now: Iso): CallOutcome {
  if (req.party.kind === "supplier") return supplierCall(world, state, req, req.party.id, now);
  if (req.party.kind === "pcp") return pcpCall(world, state, req);
  return patientCall(world, state, req, now);
}

const blankSupplier: SupplierCallFacts = {
  contactName: null,
  acceptingNewMedicare: "unknown",
  stocksK0001: "unknown",
  offeredHcpcs: null,
  servesPatientZip: "unknown",
  acceptsAssignment: "unknown",
  deliveryBusinessDays: null,
  orderPacketReceived: "unknown",
  deliveryDate: null,
  delivered: "unknown",
  summary: "",
};

function supplierCall(world: World, state: CaseState, req: CallRequest, id: string, now: Iso): CallOutcome {
  const persona = world.config.suppliers[id];
  const sup = state.suppliers[id];
  const who = sup.name;
  const answered = (truth: SupplierCallFacts, transcript: string): CallOutcome => ({ disposition: "answered", transcript, truth });

  if (req.purpose === "qualify") {
    const pick = nth(persona.pickup, sup.attempts);
    if (pick !== "human") return unanswered(pick, who);
    const opening: [string, string][] = [
      [who, `${who}, this is ${persona.contactName}.`],
      ["Agent", `Hello, this is an AI assistant calling for a patient advocacy service, and this call is recorded. I'm checking whether you can supply a standard manual wheelchair, code ${HCPCS}, for an Original Medicare patient in ZIP ${state.intake.patient.zip}. Are you taking new Medicare patients?`],
    ];

    if (!persona.acceptingNew)
      return answered(
        { ...blankSupplier, contactName: persona.contactName, acceptingNewMedicare: "no", summary: "Not taking new Medicare patients." },
        script(...opening, [who, "Not right now, sorry. We're not taking any new Medicare patients until next quarter."], ["Agent", "Understood, thank you for your time."]),
      );

    const lines = [...opening, [who, "Yes, we are."]] as [string, string][];
    const facts: SupplierCallFacts = { ...blankSupplier, contactName: persona.contactName, acceptingNewMedicare: "yes" };

    lines.push(["Agent", `Do you have a ${HCPCS} standard manual wheelchair in stock?`]);
    if (!persona.hasK0001) {
      facts.stocksK0001 = "no";
      facts.offeredHcpcs = persona.offersInstead ?? null;
      lines.push([who, persona.offersInstead ? `We're out of the standard ones. I could do a lightweight chair, that's ${persona.offersInstead}.` : "No, we're out and I don't have a date for more."]);
      facts.summary = persona.offersInstead ? `Out of ${HCPCS}; offered ${persona.offersInstead} instead.` : `Out of ${HCPCS}.`;
      return answered(facts, script(...lines, ["Agent", `Thank you. The order is for ${HCPCS} specifically, so I'll note that.`]));
    }
    facts.stocksK0001 = "yes";
    lines.push([who, "Yes, we have those."], ["Agent", `Do you deliver to ${state.intake.patient.zip}?`]);

    facts.servesPatientZip = yn(persona.servesZip);
    if (!persona.servesZip) {
      facts.summary = "Does not deliver to the patient's ZIP.";
      return answered(facts, script(...lines, [who, "No, that's outside our delivery area."], ["Agent", "Understood, thank you."]));
    }
    lines.push([who, "Yes, that's in our area."], ["Agent", "Do you accept Medicare assignment for all thirteen rental months?"]);

    if (persona.vagueOnFirstCall && sup.attempts === 0) {
      facts.summary = "Stock and area confirmed. Must check assignment and delivery time with billing; call back.";
      return answered(facts, script(...lines, [who, "I'd have to check with billing on that, and on delivery times. Can you call back this afternoon?"], ["Agent", "Of course. I'll call back this afternoon."]));
    }

    facts.acceptsAssignment = yn(persona.acceptsAssignment);
    if (!persona.acceptsAssignment) {
      facts.summary = "Does not accept assignment; patient would pay up front.";
      return answered(facts, script(...lines, [who, "No, we're non-participating. The patient pays us up front and claims it back."], ["Agent", "Thank you, I'll note that."]));
    }
    facts.deliveryBusinessDays = persona.deliveryDays;
    facts.summary = `Can supply ${HCPCS}, accepts assignment, delivery in ${persona.deliveryDays} business days.`;
    return answered(
      facts,
      script(...lines, [who, "Yes, we accept assignment."], ["Agent", "Once you have the signed order, how soon could you deliver?"], [who, `About ${persona.deliveryDays} business days.`], ["Agent", "Thank you. We'll send the order as soon as the doctor has signed it."]),
    );
  }

  // Ground truth holds only what is said on the call: they answer with their name.
  const base: SupplierCallFacts = { ...blankSupplier, contactName: persona.contactName };
  const hello: [string, string] = [who, `${who}, ${persona.contactName} speaking.`];
  const promised = promisedDelivery(world, state, id);

  if (req.purpose === "schedule_delivery") {
    if (persona.afterHandoff === "silent_at_handoff") return unanswered("no_answer", who);
    if (persona.afterHandoff === "swaps_code")
      return answered(
        { ...base, orderPacketReceived: "yes", stocksK0001: "no", offeredHcpcs: "K0003", summary: "Has the order but wants to supply K0003 instead." },
        script(hello, ["Agent", `I'm calling to confirm you received the order for ${state.intake.patient.name} and to schedule delivery.`], [who, "We got it. We're actually out of the standard chairs now, so we'll send a lightweight one, K0003. Same thing really."], ["Agent", `The signed order is for ${HCPCS}, so I can't agree to a different code. I'll come back to you.`]),
      );
    const date = isoDate(endOfBusinessDay(now, persona.deliveryDays));
    world.memory.deliveries[id] = { date, happens: persona.afterHandoff === "delivers" };
    return answered(
      { ...base, orderPacketReceived: "yes", stocksK0001: "yes", offeredHcpcs: HCPCS, deliveryDate: date, summary: `Order received, ${HCPCS} confirmed, delivery ${date}.` },
      script(hello, ["Agent", `I'm calling to confirm you received the order for ${state.intake.patient.name} and to schedule delivery.`], [who, `Yes, we have the order and the notes. That's the ${HCPCS}. We can deliver on ${formatDay(date)}.`], ["Agent", `Thank you. I'll let the patient know to expect it on ${formatDay(date)}.`]),
    );
  }

  // chase_delivery
  const arrived = !!promised?.happens && isoDate(now) >= promised.date;
  if (arrived)
    return answered({ ...base, delivered: "yes", summary: "Supplier confirms the wheelchair was delivered." }, script(hello, ["Agent", "I'm calling to confirm the wheelchair was delivered."], [who, "Yes, our driver dropped it off and she signed for it."]));
  if (persona.afterHandoff === "late_once") {
    const date = isoDate(endOfBusinessDay(now, 1));
    world.memory.deliveries[id] = { date, happens: true };
    return answered(
      { ...base, delivered: "no", deliveryDate: date, summary: `Missed the date; new delivery date ${date}.` },
      script(hello, ["Agent", `The wheelchair for ${state.intake.patient.name} did not arrive on the day you gave us.`], [who, `Sorry, the truck was short a driver. It's going out on ${formatDay(date)}, that's definite.`], ["Agent", "Thank you. I'll check with the patient the morning after."]),
    );
  }
  return unanswered("no_answer", who);
}

function pcpCall(world: World, state: CaseState, req: CallRequest): CallOutcome {
  const persona = world.config.pcp;
  const who = state.intake.pcp.practice;
  const pick = nth(persona.pickup, state.order.calls);
  if (pick !== "human") return unanswered(pick, who);

  const base: PcpCallFacts = {
    contactName: persona.contactName,
    faxNumber: persona.faxNumber,
    verbalOrderInChart: "yes",
    packetReceived: "unknown",
    promisedBusinessDays: null,
    summary: "",
  };
  // Later calls do not repeat the fax number or mention the chart, so the truth does not claim them.
  const followUp: PcpCallFacts = { ...base, faxNumber: null, verbalOrderInChart: "unknown" };
  const hello: [string, string] = [who, `${who}, ${persona.contactName} speaking.`];
  const patient = state.intake.patient.name;

  if (req.purpose === "request_order")
    return {
      disposition: "answered",
      truth: { ...base, promisedBusinessDays: persona.promisedDays, summary: `${persona.contactName} handles equipment orders; fax ${persona.faxNumber}; expects ${persona.promisedDays} business days.` },
      transcript: script(hello, ["Agent", `Hello, this is an AI assistant calling for a patient advocacy service on behalf of your patient ${patient}; this call is recorded. ${state.intake.pcp.name} gave a verbal order for a standard manual wheelchair at her recent visit, and the supplier needs it in writing. Who handles equipment orders?`], [who, "That's me. I can see the verbal order in her chart."], ["Agent", "I can fax a pre-filled order for the doctor to sign, with the patient's signed authorisation. What fax number should I use?"], [who, `${persona.faxNumber}. Mark it for my attention. She signs paperwork at the end of the day, so give it ${persona.promisedDays} business days.`], ["Agent", `Thank you, ${persona.contactName}. I'll send it now.`]),
    };

  if (req.purpose === "nudge_order") {
    const has = world.memory.pcpHasPacket;
    return {
      disposition: "answered",
      truth: { ...followUp, packetReceived: yn(has), promisedBusinessDays: has ? 1 : null, summary: has ? "Packet is with the doctor; promised by tomorrow." : "Office says it never received the packet." },
      transcript: script(hello, ["Agent", `I'm following up on the wheelchair order for ${patient} that I faxed for signature.`], has ? [who, "It's in her signing folder. You'll have it by tomorrow."] : [who, "I don't have anything for her. We never got it."], ["Agent", has ? "Thank you. I'll look out for it tomorrow." : `I'll send it again now to ${persona.faxNumber}, for your attention.`]),
    };
  }

  return {
    disposition: "answered",
    truth: { ...followUp, promisedBusinessDays: 1, summary: "Office will correct the paperwork and return it tomorrow." },
    transcript: script(hello, ["Agent", `Thank you for returning the wheelchair paperwork for ${patient}. Medicare would reject it as it stands. I'll fax the specific points that need fixing.`], [who, "Okay, send it over and I'll get her to redo it tomorrow."]),
  };
}

function patientCall(world: World, state: CaseState, req: CallRequest, now: Iso): CallOutcome {
  const persona = world.config.patient;
  const pick = nth(persona.pickup, state.patient.calls);
  const who = state.intake.patient.name.split(" ")[0];
  if (pick !== "human") return unanswered(pick, who);

  const blank: PatientCallFacts = { weightUnder250Lb: "unknown", canSelfPropelOrHasCaregiver: "unknown", homeAccessOk: "unknown", deductibleMet: "unknown", delivered: "unknown", summary: "" };

  if (req.purpose === "intro")
    return {
      disposition: "answered",
      truth: {
        ...blank,
        weightUnder250Lb: yn(persona.weightUnder250),
        canSelfPropelOrHasCaregiver: yn(persona.canSelfPropelOrHasCaregiver),
        homeAccessOk: yn(persona.homeAccessOk),
        deductibleMet: persona.deductibleMet === null ? "unknown" : yn(persona.deductibleMet),
        summary: "Introduced the plan and confirmed the basics.",
      },
      transcript: script(["Agent", `Hello ${who}, this is the AI assistant from your patient advocacy service; this call is recorded. I'm arranging your wheelchair: I'll get the written order from ${state.intake.pcp.name} and find a supplier, and you don't need to chase anyone. May I ask four quick questions?`], [who, "Yes, go ahead."], ["Agent", "Do you weigh under 250 pounds?"], [who, persona.weightUnder250 ? "Yes." : "No, I'm a bit over that."], ["Agent", "Can you push the wheelchair yourself, or is there someone at home who can help?"], [who, persona.canSelfPropelOrHasCaregiver ? "My daughter is here most days, and I can manage short distances." : "No, I live alone and my arms are weak."], ["Agent", "Is there room at home to move a wheelchair around?"], [who, persona.homeAccessOk ? "Yes, it's all one level." : "It's very tight, to be honest."], ["Agent", "Have you already paid your Medicare Part B deductible this year?"], [who, persona.deductibleMet === null ? "I really don't know." : persona.deductibleMet ? "Yes, I think so." : "No, not yet."], ["Agent", "Thank you. I'll text you at each step."]),
    };

  const id = state.handoff.supplierId;
  const promised = promisedDelivery(world, state, id);
  const arrived = !!promised?.happens && isoDate(now) >= promised.date;
  return {
    disposition: "answered",
    truth: { ...blank, delivered: yn(arrived), summary: arrived ? "Wheelchair arrived." : "Wheelchair has not arrived." },
    transcript: script(["Agent", `Hello ${who}, I'm checking whether your wheelchair arrived.`], [who, arrived ? "Yes, it came yesterday. Thank you!" : "No, nobody came."], ["Agent", arrived ? "Wonderful." : "I'm sorry. I'll chase the supplier now and come back to you."]),
  };
}

// ── Fax ───────────────────────────────────────────────────────────────────

export function simulateFax(world: World, state: CaseState, req: FaxRequest, now: Iso): FutureWorldEvent[] {
  if (req.to.kind !== "pcp") return [];
  const persona = world.config.pcp;
  const m = world.memory;
  m.pcpFaxes += 1;
  if (m.pcpFaxes <= persona.lostPackets) return []; // it fell in a hole
  m.pcpHasPacket = true;

  const round = m.pcpReturns++;
  const defects = persona.orderDefects[round] ?? [];
  const missing = persona.noteMissing[round] ?? [];
  const at = addBusinessHours(now, 8 * (round === 0 ? persona.actualDays : 1));
  const today = isoDate(at);

  const wrongCode = defects.includes("wrong_hcpcs");
  const fields: OrderFields = {
    beneficiaryName: state.intake.patient.name,
    mbi: null,
    orderDate: defects.includes("missing_order_date") ? null : today,
    itemDescription: wrongCode ? "Lightweight wheelchair" : "Standard manual wheelchair",
    hcpcs: wrongCode ? "K0003" : HCPCS,
    quantity: 1,
    practitionerName: state.intake.pcp.name,
    practitionerNpi: "1234567893",
    signature: defects.includes("missing_signature") ? "none" : defects.includes("stamped_signature") ? "stamp" : "handwritten",
    signatureDate: defects.includes("missing_signature") ? null : today,
  };

  const evidence: Record<NoteCriterion, string> = {
    mobilityLimitation: "Severe bilateral knee osteoarthritis; cannot walk to the bathroom or kitchen without stopping; two falls this month.",
    caneWalkerInsufficient: "Trialled a cane and a front-wheeled walker; both unsafe due to knee buckling and poor endurance.",
    homeAccess: "Single-level apartment with elevator; doorways and hallways allow wheelchair passage.",
    willUseRegularly: "Patient motivated; will use the wheelchair daily for toileting, meals and dressing.",
    selfPropelOrCaregiver: "Adequate upper-body strength to self-propel short distances; daughter available daily to assist.",
  };
  const findings = Object.fromEntries(
    NOTE_CRITERIA.map((c) => [c, missing.includes(c) ? { status: "unknown", evidence: null } : { status: "yes", evidence: evidence[c] }]),
  ) as NoteFindings;

  const orderText = [
    "STANDARD WRITTEN ORDER",
    `Patient: ${fields.beneficiaryName}`,
    `Order date: ${fields.orderDate ?? ""}`,
    `Item: ${fields.itemDescription} (${fields.hcpcs})  Qty: ${fields.quantity}`,
    `Practitioner: ${fields.practitionerName}, NPI ${fields.practitionerNpi}`,
    `Signature: ${fields.signature === "none" ? "" : fields.signature === "stamp" ? "[rubber stamp]" : "[handwritten signature]"}  Date: ${fields.signatureDate ?? ""}`,
  ].join("\n");
  // A missing criterion is simply not written down, as in a real chart.
  const say = (...cs: NoteCriterion[]) => cs.filter((c) => !missing.includes(c)).map((c) => evidence[c]).join(" ");
  const noteText = [
    "OFFICE VISIT NOTE",
    `Patient: ${state.intake.patient.name}, 72 F`,
    `Provider: ${state.intake.pcp.name}, ${state.intake.pcp.practice}`,
    "Chief complaint: Increasing difficulty walking at home.",
    `History: ${say("mobilityLimitation", "caneWalkerInsufficient") || "Reports knee pain."}`,
    `Home and support: ${say("homeAccess", "selfPropelOrCaregiver") || "Lives in an apartment."}`,
    "Exam: Antalgic gait, bilateral knee crepitus, quadriceps 4/5.",
    `Plan: ${say("willUseRegularly")} Standard manual wheelchair ordered. Follow up in 3 months.`.replace("Plan:  ", "Plan: "),
  ].join("\n");

  const orderId = `in_${req.documentId}_order`;
  const noteId = `in_${req.documentId}_note`;
  return [
    { at, event: { type: "document.received", documentId: orderId, kind: "signed_order", via: "fax" }, document: { id: orderId, kind: "signed_order", content: { text: orderText, truth: fields } } },
    { at, event: { type: "document.received", documentId: noteId, kind: "visit_note", via: "fax" }, document: { id: noteId, kind: "visit_note", content: { text: noteText, truth: findings } } },
  ];
}
