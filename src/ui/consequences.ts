/**
 * What code concluded from each event.
 *
 * The reducer applies the rules (qualify a supplier, pass or fail an order)
 * while folding an event in, so those judgements are not events of their own.
 * To show them on the timeline next to the AI reading that fed them, fold the
 * log once and compare the state before and after each event.
 */
import { reduce } from "@/core/reduce";
import type { CaseState, StoredEvent } from "@/core/types";
import { HANDOFF_STAGES, ORDER_STAGES, SUPPLIER_STATUS } from "./describe";

const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const orderLabel = (s: string) => lowerFirst(ORDER_STAGES.find((x) => x.stage === s)?.label ?? s);
const handoffLabel = (s: string) => lowerFirst(HANDOFF_STAGES.find((x) => x.stage === s)?.label ?? s);

export function consequences(events: StoredEvent[]): Record<number, string[]> {
  const out: Record<number, string[]> = {};
  let prev: CaseState | null = null;
  for (const e of events) {
    const next = reduce(prev, e);
    if (prev) {
      const lines = diff(prev, next);
      if (lines.length) out[e.seq] = lines;
    }
    prev = next;
  }
  return out;
}

function diff(a: CaseState, b: CaseState): string[] {
  const lines: string[] = [];

  for (const id of b.callOrder) {
    const x = a.suppliers[id];
    const y = b.suppliers[id];
    if (x.status === y.status || y.status === "in_call") continue;
    if (y.status === "qualified") lines.push(`${y.name}: qualified (all four checks are an explicit yes)`);
    else if (y.status === "disqualified" || y.status === "failed") lines.push(`${y.name}: ${SUPPLIER_STATUS[y.status].toLowerCase()}. ${y.reason ?? ""}`.trim());
    else if (y.status === "retry" && x.status === "in_call") lines.push(`${y.name}: call back later`);
  }
  if (a.primaryId !== b.primaryId && b.primaryId) lines.push(`Primary supplier: ${b.suppliers[b.primaryId].name}`);
  if (a.backupId !== b.backupId && b.backupId) lines.push(`Backup supplier: ${b.suppliers[b.backupId].name}`);

  if (a.order.stage !== b.order.stage && b.order.stage !== "contacting_office")
    lines.push(`Order: ${orderLabel(b.order.stage)}`);
  if (!a.order.packetDue && b.order.packetDue) lines.push("Order: send the packet now");

  if (a.handoff.stage !== b.handoff.stage && b.handoff.stage !== "checking_delivery")
    lines.push(`Hand-off: ${handoffLabel(b.handoff.stage)}`);
  if (a.patient.intro !== b.patient.intro) lines.push("Eleanor: introduced; her answers recorded");

  for (const c of b.commitments) {
    const before = a.commitments.find((x) => x.id === c.id);
    if (!before) lines.push(`Promise recorded: ${c.description}`);
    else if (before.status !== c.status && c.status !== "void") lines.push(`Promise ${c.status}: ${c.description}`);
  }
  return lines;
}
