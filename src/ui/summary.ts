/**
 * The case at a glance: five steps and one sentence about what is happening
 * now. Pure functions of the case state, so the page header can never say
 * something the event log does not support.
 */
import { formatDay, formatLocal } from "@/core/time";
import type { CaseState, EscalationKind, Iso } from "@/core/types";

export type StepState = "done" | "active" | "blocked" | "todo";

export interface JourneyStep {
  key: "patient" | "supplier" | "order" | "handoff" | "delivery";
  label: string;
  state: StepState;
  line: string;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Escalations a human closed with something other than "try again": that track now belongs to them. */
export const takenOver = (s: CaseState) => s.escalations.filter((e) => e.status === "resolved" && e.resolution?.choice !== "retry");

export function journey(s: CaseState): JourneyStep[] {
  const open = new Set(s.escalations.filter((e) => e.status === "open").map((e) => e.kind));
  const handed = new Set(takenOver(s).map((e) => e.kind));
  /** A track is stuck when it is waiting for a human's answer, or a human has taken it over. */
  const stuck = (...kinds: EscalationKind[]): string | null =>
    kinds.some((k) => open.has(k)) ? "Waiting for a person to decide" : kinds.some((k) => handed.has(k)) ? "A person has taken this over" : null;

  const first = s.intake.patient.name.split(" ")[0];
  const sup = Object.values(s.suppliers);
  const primary = s.primaryId ? s.suppliers[s.primaryId] : null;
  const backup = s.backupId ? s.suppliers[s.backupId] : null;
  const o = s.order;
  const h = s.handoff;
  const holder = h.supplierId ? s.suppliers[h.supplierId].name : null;

  const patient = ((): Omit<JourneyStep, "key" | "label"> => {
    const why = stuck("patient_unreachable", "weight_exceeds_code", "consent_missing");
    if (why) return { state: "blocked", line: s.patient.facts.weightUnder250Lb === "no" ? `Over 250 lb: K0001 may be the wrong code. ${why}.` : `${why}.` };
    if (s.patient.intro === "done") return { state: "done", line: "Briefed; answered the coverage questions" };
    if (s.patient.inCall) return { state: "active", line: "On a call with her now" };
    return { state: "active", line: s.patient.attempts ? `No answer yet (${s.patient.attempts} ${s.patient.attempts === 1 ? "try" : "tries"})` : "Introduction call scheduled" };
  })();

  const supplier = ((): Omit<JourneyStep, "key" | "label"> => {
    if (primary) return { state: "done", line: backup ? `${primary.name}; backup ${backup.name}` : `${primary.name}; still looking for a backup` };
    const why = stuck("no_supplier");
    if (why) return { state: "blocked", line: `Nobody in the directory can serve her. ${why}.` };
    const called = sup.filter((x) => x.attempts > 0).length;
    const out = sup.filter((x) => x.status === "disqualified" || x.status === "failed").length;
    return { state: "active", line: called ? `${called} of ${sup.length} called, ${out} ruled out` : "Calls scheduled, nearest first" };
  })();

  const order = ((): Omit<JourneyStep, "key" | "label"> => {
    if (o.stage === "valid") return { state: "done", line: "Signed order and visit note pass the checks" };
    const why = stuck("pcp_unreachable", "order_stalled", "order_defective");
    if (why) return { state: "blocked", line: `${why}.` };
    if (o.stage === "needs_correction") {
      const n = (o.signedOrder?.defects?.length ?? 0) + (o.visitNote?.missing?.length ?? 0);
      return { state: "active", line: `Sent back to the office: ${plural(n, "problem")} to fix` };
    }
    if (o.stage === "awaiting_documents") return { state: "active", line: o.nudges ? `Waiting for the signature (${plural(o.nudges, "missed date")})` : "Faxed; waiting for the signature" };
    return { state: "active", line: o.calls ? "Reaching the doctor's office" : "Call to the doctor's office scheduled" };
  })();

  const handoff = ((): Omit<JourneyStep, "key" | "label"> => {
    if (h.stage === "idle") return { state: "todo", line: h.round ? "Supplier dropped; moving to the next one" : "Starts once the three steps before it are done" };
    if (h.stage === "packet_sent") return { state: "active", line: `Order faxed to ${holder}; confirming they have it` };
    return { state: "done", line: `${holder} has the order` };
  })();

  const delivery = ((): Omit<JourneyStep, "key" | "label"> => {
    if (s.status === "delivered" || h.stage === "delivered") return { state: "done", line: h.deliveryDate ? `Arrived; promised for ${formatDay(h.deliveryDate)}` : "Arrived" };
    if (h.stage === "scheduled") return { state: "active", line: h.deliveryDate ? `Due ${formatDay(h.deliveryDate)}` : "Date agreed" };
    if (h.stage === "checking_delivery") return { state: "active", line: `Asking ${first} whether it arrived` };
    if (h.stage === "chasing") return { state: "active", line: "Missed the date; chasing the supplier" };
    return { state: "todo", line: "No date yet" };
  })();

  return [
    { key: "patient", label: `${first} briefed`, ...patient },
    { key: "supplier", label: "Supplier found", ...supplier },
    { key: "order", label: "Doctor's order signed", ...order },
    { key: "handoff", label: "Handed to supplier", ...handoff },
    { key: "delivery", label: "Delivered", ...delivery },
  ];
}

export interface Headline {
  status: "delivered" | "needs_human" | "handed_over" | "working";
  label: string;
  text: string;
}

/** One sentence on what the case is doing right now. `next` is the first scheduled policy action, if any. */
export function headline(s: CaseState, next: { text: string; dueAt: Iso } | null, live: string | null): Headline {
  const open = s.escalations.filter((e) => e.status === "open");
  if (s.status === "delivered") return { status: "delivered", label: "Delivered", text: "The wheelchair has arrived and the case is closed." };
  if (open.length)
    return {
      status: "needs_human",
      label: "Needs a person",
      text: `${open[0].brief.decisionNeeded}${next ? " Other work carries on meanwhile." : ""}`,
    };
  if (takenOver(s).length && !next) return { status: "handed_over", label: "Handed to a person", text: "A person has taken over the part that was stuck. Nothing more is scheduled." };
  if (live) return { status: "working", label: "On a call", text: `${live}. The case clock waits until the call ends.` };

  // The case clock only moves when the viewer moves it, so an untouched case must say so.
  if (!Object.keys(s.calls).length) return { status: "working", label: "Ready to run", text: "Press Play, at the top right, to run the case." };

  // What are we waiting on? The soonest open promise says it best.
  const promise = s.commitments.filter((c) => c.status === "open").sort((a, b) => a.dueAt.localeCompare(b.dueAt))[0];
  if (promise) return { status: "working", label: "Working", text: `Waiting on a promise: ${promise.description}, by ${formatLocal(promise.dueAt)}.` };
  if (next) return { status: "working", label: "Working", text: `Next: ${next.text.charAt(0).toLowerCase()}${next.text.slice(1)}.` };
  return { status: "working", label: "Working", text: "Nothing is scheduled right now." };
}

export interface CaseStats {
  calls: number;
  faxes: number;
  texts: number;
  aiReadings: number;
  humanDecisions: number;
  days: number;
}

export function stats(s: CaseState, events: { actor: string; event: { type: string } }[]): CaseStats {
  const count = (type: string) => events.filter((e) => e.event.type === type).length;
  return {
    calls: count("call.started"),
    faxes: count("fax.sent"),
    texts: count("sms.sent"),
    aiReadings: events.filter((e) => e.actor === "llm").length,
    humanDecisions: events.filter((e) => e.actor === "human").length,
    days: Math.max(0, Math.round((Date.parse(s.asOf) - Date.parse(s.openedAt)) / 86_400_000)),
  };
}
