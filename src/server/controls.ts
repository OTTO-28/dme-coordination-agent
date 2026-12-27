/**
 * What a person driving the demo can do to the case: start it over with a
 * scenario, move the simulated clock, answer an escalation.
 *
 * Each function takes the engine, so tests run them on an in-memory Postgres
 * and the app runs them on the real one. None of them decides anything about
 * the case: they append events or move time, and the policy reacts.
 */
import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { addMinutes } from "@/core/time";
import type { Iso } from "@/core/types";
import type { Engine } from "@/engine/engine";
import { calls, cases } from "@/engine/schema";
import { DEMO_CASE_ID, DEMO_START, DIRECTORY, ELEANOR } from "@/sim/fixtures";
import { SCENARIOS } from "@/sim/scenarios";
import { newWorld, type Answerer, type World } from "@/sim/world";

export type ScenarioName = keyof typeof SCENARIOS;

export const isScenario = (x: unknown): x is ScenarioName => typeof x === "string" && Object.hasOwn(SCENARIOS, x);

/** Calls that run in real time. A call still being placed, or a scripted one, never holds the clock. */
export const LIVE_PROVIDERS = ["vapi-voice", "vapi-web"];

export class ClockLocked extends Error {
  constructor() {
    super("A live call is in progress. The clock waits until it ends.");
  }
}

/**
 * One clock move at a time in this process. The engine already claims each
 * due action atomically, so a second process cannot run the same work twice;
 * this only stops two button presses from racing to set the clock.
 */
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.catch(() => undefined);
  return run;
}

/** Throw away the case and everything attached to it, then open it again. The switchboard is kept. */
export function resetCase(engine: Engine, scenario: ScenarioName, caseId = DEMO_CASE_ID) {
  return serial(async () => {
    const [old] = await engine.db.select({ world: cases.world }).from(cases).where(eq(cases.id, caseId));
    const switchboard = (old?.world as World | null)?.switchboard ?? {};
    await engine.db.delete(cases).where(eq(cases.id, caseId)); // cascades to events, work, calls, documents
    await engine.ports.clock.set(DEMO_START);
    const world: World = { ...newWorld(SCENARIOS[scenario]()), scenario, nonce: randomUUID(), switchboard };
    return engine.openCase({ caseId, intake: ELEANOR, directory: DIRECTORY, world });
  });
}

/**
 * A call answered by a person or an AI persona runs in real time. Jumping the
 * simulated clock under it would let timers fire mid-conversation, so the
 * clock waits. Scripted calls are instant and never block.
 */
export async function liveCall(engine: Engine, caseId = DEMO_CASE_ID) {
  const [live] = await engine.db
    .select({ id: calls.id, provider: calls.provider, providerCallId: calls.providerCallId, party: calls.party, purpose: calls.purpose, brief: calls.brief })
    .from(calls)
    .where(and(eq(calls.caseId, caseId), eq(calls.status, "in_progress"), inArray(calls.provider, LIVE_PROVIDERS)))
    .limit(1);
  return live ?? null;
}

export type Step =
  /** Jump to the next scheduled item and run it. */
  | { kind: "next" }
  /** Move the clock forward, running everything that falls due on the way. */
  | { kind: "forward"; minutes: number }
  /** Keep jumping until nothing is scheduled, or the time budget runs out. */
  | { kind: "quiet"; budgetMs?: number };

export interface StepResult {
  now: Iso;
  /** True when nothing is scheduled and no call is running. */
  quiet: boolean;
}

export function advance(engine: Engine, step: Step): Promise<StepResult> {
  return serial(async () => {
    if (await liveCall(engine)) throw new ClockLocked();

    // A step may start a live call; the clock must stop there, not run on underneath it.
    const live = async () => (await liveCall(engine)) !== null;
    if (step.kind === "next") await engine.advanceToNext();
    else if (step.kind === "forward") await engine.advanceTo(addMinutes(await engine.now(), step.minutes), live);
    else {
      // A serverless request has a time limit, so long plays return early and
      // the caller asks again. Each jump is a complete unit of work.
      const deadline = Date.now() + (step.budgetMs ?? 20_000);
      while ((await engine.nextDueAt()) && Date.now() < deadline) {
        await engine.advanceToNext();
        if (await liveCall(engine)) break;
      }
    }
    // A live call is work in progress: its result will schedule the next step.
    return { now: await engine.now(), quiet: (await engine.nextDueAt()) === null && !(await liveCall(engine)) };
  });
}

export function resolveEscalation(engine: Engine, escalationId: string, choice: string, caseId = DEMO_CASE_ID) {
  return serial(async () => {
    const state = await engine.loadState(caseId);
    const esc = state.escalations.find((e) => e.id === escalationId);
    if (!esc || esc.status !== "open") throw new Error("That escalation is not open");
    if (!esc.brief.options.includes(choice)) throw new Error("Not one of the offered options");
    return engine.resolveEscalation(caseId, escalationId, choice);
  });
}

const ANSWERERS: Answerer[] = ["script", "ai_voice", "browser"];

/** Choose who answers a party's phone from now on. Takes effect on the next call to them. */
export async function setAnswerer(engine: Engine, key: string, answerer: Answerer, caseId = DEMO_CASE_ID) {
  if (!ANSWERERS.includes(answerer)) throw new Error("Unknown answerer");
  const state = await engine.loadState(caseId);
  if (key !== "pcp" && key !== "patient" && !state.suppliers[key]) throw new Error("Unknown party");
  return serial(async () => {
    const [row] = await engine.db.select({ world: cases.world }).from(cases).where(eq(cases.id, caseId));
    const world = row?.world as World;
    world.switchboard = { ...world.switchboard, [key]: answerer };
    if (answerer === "script") delete world.switchboard[key];
    await engine.db.update(cases).set({ world }).where(eq(cases.id, caseId));
  });
}
