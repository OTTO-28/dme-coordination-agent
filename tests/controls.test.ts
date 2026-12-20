/**
 * The demo controls: reset with a scenario, move the clock, answer an
 * escalation. Same engine and migrations as the app, on an in-memory Postgres.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { createMemoryDb } from "@/engine/db.memory";
import { Engine } from "@/engine/engine";
import { calls } from "@/engine/schema";
import { advance, ClockLocked, isScenario, resetCase, resolveEscalation } from "@/server/controls";
import { DEMO_CASE_ID, DEMO_START } from "@/sim/fixtures";
import { simPorts } from "@/sim/ports";

let engine: Engine;
beforeEach(async () => {
  const db = await createMemoryDb();
  engine = new Engine(db, simPorts(db));
});

const playToEnd = async () => {
  for (let i = 0; i < 20; i++) if ((await advance(engine, { kind: "quiet" })).quiet) return;
  throw new Error("did not go quiet");
};

describe("reset", () => {
  it("opens the case at the demo start with the chosen scenario", async () => {
    await resetCase(engine, "baseline");
    expect(await engine.now()).toBe(DEMO_START);
    expect((await engine.loadEvents(DEMO_CASE_ID))[0].event.type).toBe("case.opened");
  });

  it("starting over wipes the old case completely", async () => {
    await resetCase(engine, "baseline");
    await playToEnd();
    await resetCase(engine, "pcpNeverAnswers");
    const state = await engine.loadState(DEMO_CASE_ID);
    expect(state.status).toBe("open");
    expect(Object.keys(state.calls)).toEqual([]);
    await playToEnd();
    const after = await engine.loadState(DEMO_CASE_ID);
    expect(after.escalations.map((e) => e.kind)).toEqual(["pcp_unreachable"]);
  });

  it("only accepts known scenario names", () => {
    expect(isScenario("baseline")).toBe(true);
    expect(isScenario("toString")).toBe(false);
    expect(isScenario(undefined)).toBe(false);
  });
});

describe("the clock", () => {
  it("'next' runs one scheduled item at a time", async () => {
    await resetCase(engine, "baseline");
    const before = (await engine.loadEvents(DEMO_CASE_ID)).length;
    await advance(engine, { kind: "next" });
    expect((await engine.loadEvents(DEMO_CASE_ID)).length).toBeGreaterThan(before);
  });

  it("'forward' moves the clock even when nothing falls due", async () => {
    await resetCase(engine, "baseline");
    const { now } = await advance(engine, { kind: "forward", minutes: 60 });
    expect(now).toBe("2027-01-04T16:00:00.000Z");
  });

  it("'quiet' plays the baseline to delivery", async () => {
    await resetCase(engine, "baseline");
    await playToEnd();
    expect((await engine.loadState(DEMO_CASE_ID)).status).toBe("delivered");
  });

  it("waits while a live call is in progress, and moves again once it ends", async () => {
    await resetCase(engine, "baseline");
    await engine.db.insert(calls).values({
      id: "live1",
      caseId: DEMO_CASE_ID,
      party: { kind: "patient" },
      purpose: "intro",
      attempt: 1,
      brief: {},
      provider: "vapi-voice",
      status: "in_progress",
      startedAt: new Date(DEMO_START),
    });
    await expect(advance(engine, { kind: "next" })).rejects.toBeInstanceOf(ClockLocked);
    expect(await engine.now()).toBe(DEMO_START);

    await engine.db.delete(calls);
    await advance(engine, { kind: "next" });
    expect((await engine.loadEvents(DEMO_CASE_ID)).length).toBeGreaterThan(1);
  });
});

describe("answering an escalation", () => {
  it("accepts only an offered option on an open escalation", async () => {
    await resetCase(engine, "pcpNeverAnswers");
    await playToEnd();
    const esc = (await engine.loadState(DEMO_CASE_ID)).escalations[0];
    await expect(resolveEscalation(engine, esc.id, "do something else")).rejects.toThrow(/offered/);
    await resolveEscalation(engine, esc.id, "retry");
    await expect(resolveEscalation(engine, esc.id, "retry")).rejects.toThrow(/not open/);
  });
});
