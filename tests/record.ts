import type { StoredEvent } from "@/core/types";
import { SCENARIOS } from "@/sim/scenarios";
import { RUN_NAMES, type RunName } from "@/walkthrough/names";
import { runCase } from "./harness";

/** Play each walkthrough scenario from the start and return its event log. */
export async function recordRuns(): Promise<Record<RunName, StoredEvent[]>> {
  const runs = await Promise.all(RUN_NAMES.map(async (name) => [name, (await runCase(SCENARIOS[name]())).events] as const));
  return Object.fromEntries(runs) as Record<RunName, StoredEvent[]>;
}
