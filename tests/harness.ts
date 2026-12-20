import { replay } from "@/core/reduce";
import type { CaseState, StoredEvent } from "@/core/types";
import { createMemoryDb } from "@/engine/db.memory";
import { Engine } from "@/engine/engine";
import { DEMO_START, DIRECTORY, ELEANOR } from "@/sim/fixtures";
import { simPorts } from "@/sim/ports";
import { newWorld, type WorldConfig } from "@/sim/world";

export const START = DEMO_START;

export interface Run {
  engine: Engine;
  state: CaseState;
  events: StoredEvent[];
  /** Compact one-line-per-event trace, for reading a failing test. */
  trace: string[];
  supplier(id: string): CaseState["suppliers"][string];
  count(type: string): number;
}

export async function runCase(config: WorldConfig, intake = ELEANOR): Promise<Run> {
  const db = await createMemoryDb();
  const engine = new Engine(db, simPorts(db));
  await engine.ports.clock.set(START);
  await engine.openCase({ caseId: "eleanor", intake, directory: DIRECTORY, world: newWorld(config) });
  await engine.runUntilQuiet();

  const state = await engine.loadState("eleanor");
  const events = await engine.loadEvents("eleanor");
  return {
    engine,
    state,
    events,
    trace: events.map((e) => `${e.at.slice(5, 16)} ${e.actor.padEnd(6)} ${e.event.type} ${JSON.stringify(e.event).slice(0, 140)}`),
    supplier: (id) => state.suppliers[id],
    count: (type) => events.filter((e) => e.event.type === type).length,
  };
}

/** The projection stored in the database must equal a fresh replay of the log. */
export function replayed(run: Run) {
  return replay(run.events);
}
