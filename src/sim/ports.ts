/**
 * MOCK adapters: the simulated world wired into the engine's ports, plus a
 * simulated clock that only moves when it is told to.
 */
import { eq } from "drizzle-orm";
import { estimateCost, type CostEstimate } from "@/core/rules/cost";
import { addMinutes, formatLocal } from "@/core/time";
import type { CaseState, Iso, SmsKind } from "@/core/types";
import type { Db } from "@/engine/db";
import type { Clock, Extractor, Fax, Ports, Sms, Telephony, Writer } from "@/engine/ports";
import { cases, simClock } from "@/engine/schema";
import { renderFaxPdf } from "./render";
import { simulateCall, simulateFax, type World } from "./world";

export class SimClock implements Clock {
  constructor(private db: Db) {}
  async now(): Promise<Iso> {
    const [row] = await this.db.select().from(simClock).where(eq(simClock.id, 1));
    if (!row) throw new Error("Simulated clock has not been set");
    return row.now.toISOString();
  }
  async set(iso: Iso) {
    const now = new Date(iso);
    await this.db.insert(simClock).values({ id: 1, now }).onConflictDoUpdate({ target: simClock.id, set: { now } });
  }
}

async function withWorld<T>(db: Db, caseId: string, fn: (world: World) => T): Promise<T> {
  const [row] = await db.select({ world: cases.world }).from(cases).where(eq(cases.id, caseId));
  const world = row?.world as World | null;
  if (!world) throw new Error(`Case ${caseId} has no simulated world`);
  const result = fn(world);
  await db.update(cases).set({ world }).where(eq(cases.id, caseId));
  return result;
}

export class SimTelephony implements Telephony {
  readonly name = "sim";
  constructor(private db: Db) {}
  async place(ctx: Parameters<Telephony["place"]>[0], req: Parameters<Telephony["place"]>[1]) {
    const outcome = await withWorld(this.db, ctx.caseId, (w) => simulateCall(w, ctx.state, req, ctx.now));
    // A scripted call still takes time, so the case timeline reads like a real day.
    const minutes = outcome.disposition === "answered" ? Math.max(2, Math.round(outcome.transcript.split("\n").length * 0.6)) : 1;
    outcome.durationSeconds = minutes * 60;
    return {
      status: "in_progress" as const,
      providerCallId: `sim-${req.callId}`,
      simulated: { at: addMinutes(ctx.now, minutes), outcome },
    };
  }
}

export class SimFax implements Fax {
  constructor(private db: Db) {}
  async send(ctx: Parameters<Fax["send"]>[0], req: Parameters<Fax["send"]>[1]) {
    let fax = "";
    const later = await withWorld(this.db, ctx.caseId, (w) => {
      fax = w.config.pcp.faxNumber;
      return simulateFax(w, ctx.state, req, ctx.now);
    });
    // What comes back is paper: draw each page as a PDF, like a fax provider would hand it to us.
    for (const item of later) {
      if (!item.document) continue;
      const content = item.document.content as { text: string; truth: unknown };
      const pdfBase64 = await renderFaxPdf(
        { kind: item.document.kind, text: content.text, truth: content.truth },
        { from: ctx.state.intake.pcp.practice, fax, sentAt: formatLocal(item.at) },
      );
      item.document.content = { ...content, pdfBase64 };
    }
    return { later };
  }
}

/** The sms.sent event is the record; nothing leaves the building. */
export class SimSms implements Sms {
  async send() {}
}

/** Stands in for the LLM in fast tests: returns what the scripted persona meant. */
export class TruthExtractor implements Extractor {
  readonly name = "scripted";
  async call(input: Parameters<Extractor["call"]>[0]) {
    if (input.truth === undefined) throw new Error("Scripted call has no ground truth");
    return input.truth;
  }
  async document(input: Parameters<Extractor["document"]>[0]) {
    return (input.content as { truth: unknown }).truth;
  }
}

const usd = (n: number) => `$${n.toFixed(2)}`;

export function costSentence(c: CostEstimate): string {
  const share = `Your share is 20% of each monthly rental: ${usd(c.shareMonths1to3)} a month for 3 months, then ${usd(c.shareMonths4to13)} a month for 10 months (${usd(c.shareTotal)} in all). After 13 months the chair is yours.`;
  if (c.deductibleMet === "yes") return share;
  return `${share} If you have not yet met this year's ${usd(c.deductible)} Part B deductible, that comes first, so the most you would pay in total is ${usd(c.worstCaseTotal)}.`;
}

/** Fixed wording. The LLM writer may rephrase, but must keep every figure. */
export class TemplateWriter implements Writer {
  async sms(kind: SmsKind, facts: Record<string, unknown>, state: CaseState) {
    const first = state.intake.patient.name.split(" ")[0];
    const f = facts as Record<string, string>;
    switch (kind) {
      case "case_started":
        return `Hi ${first}, this is your patient advocacy service. We are arranging your wheelchair: we'll get the written order from ${f.doctor} and find a supplier. You don't need to call anyone. We'll text you at each step.`;
      case "missed_call":
        return `Hi ${first}, we tried to call you about your wheelchair. Nothing is wrong. We'll try again later today.`;
      case "supplier_found":
        return `Good news, ${first}: ${f.supplierName} can supply your wheelchair and accepts Medicare. We're now waiting on your doctor's signed order.`;
      case "order_signed":
        // Say only what is true: the order goes out once there is a supplier and she has been briefed.
        return `${f.doctor} has signed your wheelchair order. ${
          !state.primaryId
            ? "We're still looking for a supplier and will text you when we have one."
            : state.patient.intro !== "done"
              ? "A supplier is ready. We need a short call with you before delivery can be arranged."
              : "We're sending it to the supplier to arrange delivery."
        }`;
      case "please_call_doctor":
        return `${first}, your doctor's office is slow to return the signed wheelchair order. A call from you often helps: ${f.practice}, ${f.phone}. Just say "please sign and fax back my wheelchair order". We'll keep chasing too.`;
      case "delivery_scheduled":
        return `${first}, ${f.supplierName} will deliver your wheelchair on ${f.deliveryDay}. ${costSentence(facts.cost as CostEstimate)}`;
      case "supplier_changed":
        return `${first}, the first supplier let us down, so we've moved your order to ${f.supplierName}. We'll text you the new delivery day.`;
      case "delivered":
        return `Glad your wheelchair arrived, ${first}. The supplier bills Medicare each month. ${costSentence(facts.cost as CostEstimate)} Text us if anything is wrong with it.`;
    }
  }
}

export function simPorts(db: Db): Ports {
  return {
    clock: new SimClock(db),
    telephony: new SimTelephony(db),
    fax: new SimFax(db),
    sms: new SimSms(),
    extractor: new TruthExtractor(),
    writer: new TemplateWriter(),
  };
}

// Re-exported so callers that only want the arithmetic need not know where it lives.
export { estimateCost };
