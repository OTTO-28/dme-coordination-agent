import { asc } from "drizzle-orm";
import type { StoredEvent } from "@/core/types";
import { documents } from "@/engine/schema";
import { SCENARIOS } from "@/sim/scenarios";
import { FAX_SAMPLES, RUN_NAMES, type FaxSample, type RunName } from "@/walkthrough/names";
import { runCase } from "./harness";

/** Play each walkthrough scenario from the start and return its event log. */
export async function recordRuns(): Promise<Record<RunName, StoredEvent[]>> {
  const runs = await Promise.all(RUN_NAMES.map(async (name) => [name, (await runCase(SCENARIOS[name]())).events] as const));
  return Object.fromEntries(runs) as Record<RunName, StoredEvent[]>;
}

/** The paperwork itself, as the engine stored it: what we sent, and the pages the mock office drew. */
export async function recordFaxes(): Promise<{ samples: FaxSample[]; pdfs: Record<string, string> }> {
  const pdfs: Record<string, string> = {};
  const pages = async (scenario: (typeof FAX_SAMPLES)[number]["run"]) => {
    const run = await runCase(SCENARIOS[scenario]());
    return run.engine.db.select().from(documents).orderBy(asc(documents.at), asc(documents.id));
  };
  const [baseline, orderStampedThenStillWrong] = await Promise.all([pages("baseline"), pages("orderStampedThenStillWrong")]);
  const runs = { baseline, orderStampedThenStillWrong };
  const samples = FAX_SAMPLES.map(({ id, run, kind }) => {
    const doc = runs[run].find((d) => d.kind === kind)!;
    const { pdfBase64, ...content } = doc.content as Record<string, unknown> & { pdfBase64?: string };
    if (pdfBase64) pdfs[id] = pdfBase64;
    return { id, direction: doc.direction, at: doc.at.toISOString(), content };
  });
  return { samples, pdfs };
}
