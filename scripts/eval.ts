/**
 * How well does the model read? Evidence for "the LLM reads, code decides".
 *
 * 1. Play every scenario with scripted reading, and collect each distinct
 *    call transcript and faxed page together with what the counterparty
 *    actually meant (the simulator's ground truth).
 * 2. Run each one through Gemini.
 * 3. Score two things:
 *    - fields: does each extracted field match the truth?
 *    - decisions: does code reach the same verdict from the model's fields as
 *      from the truth (supplier qualified or not, order defects, note gaps)?
 *    A "false yes" (truth is no/unknown, model says yes) is counted apart,
 *    because that is the error that could let a bad supplier or order through.
 *
 *   pnpm eval                                  # GEMINI_MODEL or the default
 *   pnpm eval gemini-3.5-flash-lite gemini-helium
 *   pnpm eval --limit 5 gemini-4-helium        # a quick sample
 *   pnpm eval --hard                           # hand-written hard transcripts (hedges, corrections, substitutes)
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { DEFAULT_MODEL, GeminiClient } from "@/adapters/gemini/client";
import { GeminiExtractor } from "@/adapters/gemini/extractor";
import { NoteFindings, OrderFields, PatientCallFacts, PcpCallFacts, SupplierCallFacts } from "@/core/facts";
import { checkNote, validateOrder } from "@/core/rules/order";
import { judgeSupplier } from "@/core/rules/suppliers";
import type { CallPurpose, Party } from "@/core/types";
import { createMemoryDb } from "@/engine/db.memory";
import { Engine } from "@/engine/engine";
import { calls, documents } from "@/engine/schema";
import { advance, resetCase } from "@/server/controls";
import { flattenFacts, sameField } from "@/sim/compare";
import { ELEANOR } from "@/sim/fixtures";
import { simPorts } from "@/sim/ports";
import { SCENARIOS } from "@/sim/scenarios";
import { HARD_CASES, HARD_NOW, SUPPLIER_BRIEF } from "./hard-cases";

type Item =
  | { id: string; type: "call"; party: Party; purpose: CallPurpose; transcript: string; brief: Record<string, unknown>; now: string; truth: Record<string, unknown>; qualifies?: boolean; trap?: string }
  | { id: string; type: "document"; kind: "signed_order" | "visit_note"; content: unknown; truth: Record<string, unknown> };

/**
 * What speech-to-text does to a clean transcript, as seen on real Vapi calls:
 * codes come out as "k 0 0 1", ZIP codes and phone numbers digit by digit,
 * and the agent's lines lose their capitals. Same truth, harder reading.
 */
export function asSpoken(transcript: string): string {
  return transcript
    .replace(/K0001/g, "k 0 0 1")
    .replace(/K0003/g, "k 0 0 3")
    .replace(/\b(\d{5})\b/g, (z) => z.split("").join(" "))
    .replace(/\((\d{3})\) (\d{3})-(\d{4})/g, (_m, a, b, c) => `${a}${b}${c}`.split("").join(" "))
    .split("\n")
    .map((l) => (l.startsWith("Agent:") ? `Agent:${l.slice(6).toLowerCase()}` : l))
    .join("\n");
}

async function corpus(): Promise<Item[]> {
  const items = new Map<string, Item>();
  for (const name of Object.keys(SCENARIOS) as (keyof typeof SCENARIOS)[]) {
    const db = await createMemoryDb();
    const engine = new Engine(db, simPorts(db));
    await resetCase(engine, name);
    while (!(await advance(engine, { kind: "quiet" })).quiet);

    for (const c of await db.select().from(calls)) {
      if (c.disposition !== "answered" || !c.transcript || !c.truth) continue;
      items.set(`call:${c.transcript}`, {
        id: `${name}/${c.id}`,
        type: "call",
        party: c.party,
        purpose: c.purpose,
        transcript: c.transcript,
        brief: c.brief,
        now: (c.endedAt ?? c.startedAt).toISOString(),
        truth: c.truth as Record<string, unknown>,
      });
    }
    for (const d of await db.select().from(documents)) {
      if (d.direction !== "in") continue;
      const content = d.content as { text: string; truth: Record<string, unknown> };
      const sig = (content.truth as { signature?: string }).signature ?? "";
      items.set(`doc:${content.text}:${sig}`, {
        id: `${name}/${d.id}`,
        type: "document",
        kind: d.kind as "signed_order" | "visit_note",
        content: { pdfBase64: (d.content as { pdfBase64?: string }).pdfBase64 },
        truth: content.truth,
      });
    }
  }
  const clean = [...items.values()];
  const spoken = clean.flatMap((i): Item[] => (i.type === "call" ? [{ ...i, id: `${i.id}~spoken`, transcript: asSpoken(i.transcript) }] : []));
  return [...clean, ...spoken];
}

// ── Scoring ───────────────────────────────────────────────────────────────

interface Scored {
  id: string;
  label: string;
  ok: boolean;
  ms: number;
  fields: { field: string; truth: unknown; got: unknown; ok: boolean; falseYes: boolean }[];
  decision: { truth: string; got: string; ok: boolean } | null;
  error?: string;
}

function decisionOf(item: Item, facts: Record<string, unknown>): string {
  if (item.type === "document")
    return item.kind === "signed_order"
      ? validateOrder(facts as OrderFields, ELEANOR).sort().join(",") || "passes"
      : checkNote(facts as NoteFindings).sort().join(",") || "passes";
  if (item.party.kind === "supplier" && item.purpose === "qualify") {
    const v = judgeSupplier(facts as SupplierCallFacts);
    // A hard case lists only the fields that are not arguable, so compare the one thing that matters: may code qualify?
    if (item.qualifies !== undefined) return (facts === item.truth ? item.qualifies : v.status === "qualified") ? "qualified" : "not qualified";
    return v.status === "disqualified" ? `ruled out: ${v.reason.split(":")[0]}` : v.status;
  }
  return "";
}

async function score(extractor: GeminiExtractor, item: Item): Promise<Scored> {
  const label = item.type === "call" ? (item.trap ? `hard: ${item.trap}` : `${item.party.kind}/${item.purpose}${item.id.endsWith("~spoken") ? " (spoken)" : ""}`) : item.kind;
  const t = Date.now();
  try {
    const raw =
      item.type === "call"
        ? await extractor.call({ party: item.party, purpose: item.purpose, transcript: item.transcript, brief: item.brief, now: item.now })
        : await extractor.document({ kind: item.kind, content: item.content });
    const schema =
      item.type === "document"
        ? item.kind === "signed_order"
          ? OrderFields
          : NoteFindings
        : item.party.kind === "supplier"
          ? SupplierCallFacts
          : item.party.kind === "pcp"
            ? PcpCallFacts
            : PatientCallFacts;
    const got = schema.parse(raw) as Record<string, unknown>;
    const truth = flattenFacts(item.truth);
    const mine = flattenFacts(got);
    const fields = Object.keys(truth)
      .filter((f) => f !== "summary")
      .map((field) => {
        const ok = sameField(field, truth[field], mine[field]);
        return { field, truth: truth[field], got: mine[field], ok, falseYes: !ok && mine[field] === "yes" };
      });
    const dt = decisionOf(item, item.truth);
    const dg = decisionOf(item, got);
    return {
      id: item.id,
      label,
      ms: Date.now() - t,
      ok: fields.every((f) => f.ok),
      fields,
      decision: dt || dg ? { truth: dt, got: dg, ok: dt === dg } : null,
    };
  } catch (err) {
    return { id: item.id, label, ms: Date.now() - t, ok: false, fields: [], decision: null, error: err instanceof Error ? err.message : String(err) };
  }
}

// ── Report ────────────────────────────────────────────────────────────────

function report(model: string, results: Scored[]) {
  const fields = results.flatMap((r) => r.fields);
  const decisions = results.filter((r) => r.decision);
  const errors = results.filter((r) => r.error);
  const falseYes = fields.filter((f) => f.falseYes);
  const pct = (a: number, b: number) => (b ? `${((100 * a) / b).toFixed(1)}%` : "n/a");
  const ms = results.map((r) => r.ms).sort((a, b) => a - b);
  const summary = {
    model,
    items: results.length,
    errors: errors.length,
    fieldAccuracy: pct(fields.filter((f) => f.ok).length, fields.length),
    fieldsChecked: fields.length,
    falseYes: falseYes.length,
    decisionAgreement: pct(decisions.filter((r) => r.decision!.ok).length, decisions.length),
    decisionsChecked: decisions.length,
    medianMs: ms[Math.floor(ms.length / 2)] ?? 0,
  };

  console.log(`\n== ${model}`);
  console.log(
    `items ${summary.items} · errors ${summary.errors} · fields ${summary.fieldAccuracy} of ${summary.fieldsChecked} · ` +
      `false yes ${summary.falseYes} · decisions ${summary.decisionAgreement} of ${summary.decisionsChecked} · median ${summary.medianMs} ms`,
  );
  const byLabel = new Map<string, Scored[]>();
  for (const r of results) byLabel.set(r.label, [...(byLabel.get(r.label) ?? []), r]);
  for (const [label, rs] of byLabel) {
    const f = rs.flatMap((r) => r.fields);
    console.log(`  ${label.padEnd(28)} ${String(rs.length).padStart(3)} items  fields ${pct(f.filter((x) => x.ok).length, f.length).padStart(6)}`);
  }
  for (const r of results) {
    if (r.error) console.log(`  ERROR ${r.id}: ${r.error.slice(0, 160)}`);
    for (const f of r.fields.filter((x) => !x.ok))
      console.log(`  miss ${r.id} ${f.field}: truth=${JSON.stringify(f.truth)} got=${JSON.stringify(f.got)}${f.falseYes ? "  << FALSE YES" : ""}`);
    if (r.decision && !r.decision.ok) console.log(`  DECISION ${r.id}: truth "${r.decision.truth}" vs model "${r.decision.got}"`);
  }
  return summary;
}

async function main() {
  const args = process.argv.slice(2);
  const hi = args.indexOf("--hard");
  const hard = hi >= 0;
  if (hard) args.splice(hi, 1);
  const li = args.indexOf("--limit");
  const limit = li >= 0 ? Number(args.splice(li, 2)[1]) : Infinity;
  const models = args.length ? args : [process.env.GEMINI_MODEL?.trim() || DEFAULT_MODEL];
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) throw new Error("Set GEMINI_API_KEY in .env.local");

  const all: Item[] = hard
    ? HARD_CASES.map((c) => ({ ...c, id: `hard/${c.id}`, type: "call" as const, brief: c.party.kind === "supplier" ? SUPPLIER_BRIEF : {}, now: HARD_NOW }))
    : await corpus();
  // A --limit sample takes every n-th item, so it still covers calls, spoken calls and pages.
  const items = Number.isFinite(limit) ? all.filter((_, i) => i % Math.ceil(all.length / limit) === 0) : all;
  console.log(
    `Corpus: ${items.length} items (${items.filter((i) => i.type === "call" && !i.id.endsWith("~spoken")).length} call transcripts, ` +
      `${items.filter((i) => i.id.endsWith("~spoken")).length} of them again as speech-to-text, ${items.filter((i) => i.type === "document").length} faxed pages), from ${Object.keys(SCENARIOS).length} scenarios.`,
  );

  mkdirSync("docs/eval", { recursive: true });
  const summaries = [];
  for (const model of models) {
    const extractor = new GeminiExtractor(new GeminiClient(key, model));
    const results: Scored[] = [];
    for (const [i, item] of items.entries()) {
      results.push(await score(extractor, item));
      const last = results.at(-1)!;
      if (process.stdout.isTTY) process.stdout.write(`\r  ${model}: ${i + 1}/${items.length}`);
      else console.log(`  ${model} ${i + 1}/${items.length} ${last.label} ${last.ms} ms ${last.error ? "ERROR" : last.ok ? "ok" : "miss"}`);
    }
    const summary = report(model, results);
    summaries.push(summary);
    writeFileSync(`docs/eval/${model}${hard ? ".hard" : ""}.json`, JSON.stringify({ summary, results }, null, 2));
  }
  console.log("\nSummary");
  console.table(summaries);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
