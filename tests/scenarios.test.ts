/**
 * Each failure mode from the brief as a replayable scenario.
 *
 * These run the real orchestrator (reducer, policy, engine, Postgres) against
 * scripted counterparties. No LLM is involved, so they are exact and fast.
 */
import { describe, expect, it } from "vitest";
import { replay } from "@/core/reduce";
import type { StoredEvent } from "@/core/types";
import { createMemoryDb } from "@/engine/db.memory";
import { Engine } from "@/engine/engine";
import { DIRECTORY, ELEANOR } from "@/sim/fixtures";
import { simPorts } from "@/sim/ports";
import { SCENARIOS } from "@/sim/scenarios";
import { newWorld } from "@/sim/world";
import { headline, journey } from "@/ui/summary";
import { replayed, runCase, START } from "./harness";

const openEscalations = (run: Awaited<ReturnType<typeof runCase>>) =>
  run.state.escalations.filter((e) => e.status === "open").map((e) => e.kind);

describe("baseline: a realistic mix of suppliers", () => {
  it("gets the wheelchair delivered with no human involved", async () => {
    const run = await runCase(SCENARIOS.baseline());
    expect(run.state.status, run.trace.join("\n")).toBe("delivered");
    expect(run.state.escalations).toEqual([]);
    expect(run.state.handoff.supplierId).toBe("s04");
    expect(run.state.order.stage).toBe("valid");
  });

  it("disqualifies suppliers for the right reasons, in code", async () => {
    const run = await runCase(SCENARIOS.baseline());
    expect(run.supplier("s09").reason).toMatch(/new Medicare patients/);
    expect(run.supplier("s07").reason).toMatch(/K0003 instead of K0001/);
    expect(run.supplier("s10").reason).toMatch(/assignment/);
    expect(run.supplier("s12").reason).toMatch(/area/);
    // Stops calling once it has a primary and a backup: the far end of the list is never rung.
    expect(Object.values(run.state.suppliers).filter((s) => s.status === "qualified").map((s) => s.id)).toEqual(["s04", "s08"]);
    expect([run.state.primaryId, run.state.backupId]).toEqual(["s04", "s08"]);
    expect(["s05", "s11", "s06"].map((id) => run.supplier(id).status)).toEqual(["untried", "untried", "untried"]);
  });

  it("keeps the patient informed at each step, with figures computed in code", async () => {
    const run = await runCase(SCENARIOS.baseline());
    const kinds = run.state.patient.sms.map((m) => m.kind);
    expect(kinds).toEqual(["case_started", "supplier_found", "order_signed", "delivery_scheduled", "delivered"]);
    const scheduled = run.state.patient.sms.find((m) => m.kind === "delivery_scheduled")!.body;
    expect(scheduled).toContain("$7.09 a month for 3 months");
    expect(scheduled).toContain("$5.32 a month for 10 months");
    expect(scheduled).toContain("$308.02"); // deductible status unknown, so the worst case is stated
  });

  it("rebuilds exactly the same state by replaying the event log", async () => {
    const run = await runCase(SCENARIOS.baseline());
    expect(replayed(run)).toEqual(run.state);
  });
});

describe("the supplier says yes, then goes silent", () => {
  it("misses the delivery date: fails over to the backup and still delivers", async () => {
    const run = await runCase(SCENARIOS.supplierGoesSilent());
    expect(run.state.status, run.trace.join("\n")).toBe("delivered");
    expect(run.supplier("s04").status).toBe("failed");
    expect(run.supplier("s04").reason).toMatch(/missed it/);
    expect(run.state.handoff.supplierId).not.toBe("s04");
    expect(run.state.patient.sms.map((m) => m.kind)).toContain("supplier_changed");
    expect(run.state.escalations).toEqual([]);
  });

  it("stops answering once it has the order: fails over", async () => {
    const run = await runCase(SCENARIOS.supplierSilentAtHandoff());
    expect(run.state.status, run.trace.join("\n")).toBe("delivered");
    expect(run.supplier("s04").status).toBe("failed");
  });

  it("is late once but gives a new date: stays with the supplier", async () => {
    const run = await runCase(SCENARIOS.supplierLateOnce());
    expect(run.state.status, run.trace.join("\n")).toBe("delivered");
    expect(run.state.handoff.supplierId).toBe("s04");
    expect(run.state.handoff.reschedules).toBe(1);
  });

  it("tries to swap the billing code at hand-off: dropped before delivery", async () => {
    const run = await runCase(SCENARIOS.supplierSwapsCode());
    expect(run.state.status, run.trace.join("\n")).toBe("delivered");
    expect(run.supplier("s04").reason).toMatch(/K0003/);
    expect(run.state.handoff.supplierId).not.toBe("s04");
  });
});

describe("the supplier can't actually serve her", () => {
  it("no supplier qualifies: escalates with every reason listed", async () => {
    const run = await runCase(SCENARIOS.noSupplierCanServe());
    expect(openEscalations(run)).toContain("no_supplier");
    const brief = run.state.escalations.find((e) => e.kind === "no_supplier")!.brief;
    expect(brief.tried).toHaveLength(12);
    // The order track does not wait for suppliers.
    expect(run.state.order.stage).toBe("valid");
  });
});

describe("the request falls in a hole", () => {
  it("the office never got the fax: notices the missed date, resends, completes", async () => {
    const run = await runCase(SCENARIOS.requestFallsInAHole());
    expect(run.state.status, run.trace.join("\n")).toBe("delivered");
    expect(run.count("commitment.broken")).toBe(1);
    expect(run.state.order.packetsSent).toBe(2);
    expect(run.state.escalations).toEqual([]);
  });

  it("the office never picks up: asks the patient to help, then a human", async () => {
    const run = await runCase(SCENARIOS.pcpNeverAnswers());
    expect(openEscalations(run)).toEqual(["pcp_unreachable"]);
    expect(run.state.order.patientLeverUsed).toBe(true);
    // Suppliers were still found while the order was stuck.
    expect(run.state.primaryId).toBe("s04");
    expect(run.state.status).toBe("open");
  });

  it("the office loses it every time: escalates after repeated missed dates", async () => {
    const run = await runCase(SCENARIOS.pcpKeepsLosingIt());
    expect(openEscalations(run)).toEqual(["order_stalled"]);
    expect(run.state.order.patientLeverUsed).toBe(true);
  });
});

describe("the order is wrong", () => {
  it("wrong billing code: caught before any supplier sees it, corrected", async () => {
    const run = await runCase(SCENARIOS.orderWrongCode());
    expect(run.state.status, run.trace.join("\n")).toBe("delivered");
    expect(run.state.order.corrections).toBe(1);
    // No supplier was sent anything until the order passed.
    const firstHandoff = run.events.findIndex((e) => e.event.type === "fax.sent" && e.event.to.kind === "supplier");
    const lastOrderCheck = run.events.findLastIndex((e) => e.event.type === "document.extracted");
    expect(firstHandoff).toBeGreaterThan(lastOrderCheck);
  });

  it("visit note does not support medical need: asks for the missing points", async () => {
    const run = await runCase(SCENARIOS.noteMissingCriteria());
    expect(run.state.status, run.trace.join("\n")).toBe("delivered");
    expect(run.state.order.corrections).toBe(1);
  });

  it("still wrong after two corrections: escalates with the defects", async () => {
    const run = await runCase(SCENARIOS.orderStampedThenStillWrong());
    expect(openEscalations(run)).toEqual(["order_defective"]);
    const brief = run.state.escalations[0].brief;
    expect(brief.tried.join(" ")).toMatch(/signature is missing/);
    expect(run.count("fax.sent")).toBe(3); // nothing was ever sent to a supplier
  });
});

describe("the patient goes quiet", () => {
  it("never answers: escalates, but supplier and order work still finish", async () => {
    const run = await runCase(SCENARIOS.patientGoesQuiet());
    expect(openEscalations(run)).toEqual(["patient_unreachable"]);
    expect(run.state.order.stage).toBe("valid");
    expect(run.state.primaryId).toBe("s04");
    expect(run.state.handoff.stage).toBe("idle");
  });

  it("misses the first call: texts her, retries, carries on", async () => {
    const run = await runCase(SCENARIOS.patientMissesFirstCall());
    expect(run.state.status, run.trace.join("\n")).toBe("delivered");
    expect(run.state.patient.sms.map((m) => m.kind)).toContain("missed_call");
  });

  it("says she is over 250 lb: stops and asks a human, because the code would change", async () => {
    const run = await runCase(SCENARIOS.patientOverWeightLimit());
    expect(openEscalations(run)).toEqual(["weight_exceeds_code"]);
    expect(run.state.handoff.stage).toBe("idle");
  });
});

describe("a human answers an escalation", () => {
  it("'retry' on an unreachable office resumes the case", async () => {
    const run = await runCase(SCENARIOS.pcpNeverAnswers());
    const esc = run.state.escalations[0];
    const calls = run.state.order.calls;
    await run.engine.resolveEscalation("eleanor", esc.id, "retry");
    await run.engine.runUntilQuiet();
    const after = await run.engine.loadState("eleanor");
    expect(after.order.calls).toBeGreaterThan(calls);
    expect(after.escalations.filter((e) => e.status === "open").map((e) => e.kind)).toEqual(["pcp_unreachable"]);
  });
});

describe("'try again' always leads somewhere", () => {
  it("on 'no supplier': every ruled-out supplier is asked once more, and the case never stalls", async () => {
    const run = await runCase(SCENARIOS.noSupplierCanServe());
    const esc = run.state.escalations.find((e) => e.kind === "no_supplier")!;
    const before = run.count("call.started");
    await run.engine.resolveEscalation("eleanor", esc.id, "retry");
    await run.engine.runUntilQuiet();
    const after = await run.engine.loadState("eleanor");
    const events = await run.engine.loadEvents("eleanor");
    expect(events.filter((e) => e.event.type === "call.started").length).toBe(before + 12);
    // Nothing changed in the world, so it asks again. It does not end in a system error.
    expect(after.escalations.filter((e) => e.status === "open").map((e) => e.kind)).toEqual(["no_supplier"]);
    expect(after.failedActions).toEqual([]);
  });

  it("on a failed step: the step runs again once the cause is gone", async () => {
    const db = await createMemoryDb();
    const ports = simPorts(db);
    const reader = ports.extractor;
    let broken = true;
    ports.extractor = {
      name: reader.name,
      call: (i) => (broken ? Promise.reject(new Error("reader is down")) : reader.call(i)),
      document: (i) => reader.document(i),
    };
    const engine = new Engine(db, ports);
    await engine.ports.clock.set(START);
    await engine.openCase({ caseId: "eleanor", intake: ELEANOR, directory: DIRECTORY, world: newWorld(SCENARIOS.baseline()) });
    await engine.runUntilQuiet();
    let state = await engine.loadState("eleanor");
    expect(state.escalations.filter((e) => e.status === "open").map((e) => e.kind)).toEqual(["system_error"]);

    broken = false;
    await engine.resolveEscalation("eleanor", state.escalations.find((e) => e.kind === "system_error")!.id, "retry");
    await engine.runUntilQuiet();
    state = await engine.loadState("eleanor");
    expect(state.status).toBe("delivered");
    expect(state.failedActions).toEqual([]);
  });
});

describe("values a reader returns that code cannot use", () => {
  const facts = (deliveryDate: string | null, days: number | null) => ({
    contactName: null,
    acceptingNewMedicare: "yes" as const,
    stocksK0001: "yes" as const,
    offeredHcpcs: null,
    servesPatientZip: "yes" as const,
    acceptsAssignment: "yes" as const,
    deliveryBusinessDays: days,
    orderPacketReceived: "yes" as const,
    deliveryDate,
    delivered: "unknown" as const,
    summary: "",
  });
  const at = "2027-01-06T16:00:00.000Z";
  const base = (): StoredEvent[] => [
    { seq: 1, at, actor: "system", event: { type: "case.opened", caseId: "c", intake: ELEANOR, directory: DIRECTORY } },
    { seq: 2, at, actor: "system", event: { type: "call.started", callId: "q", party: { kind: "supplier", id: "s04" }, purpose: "qualify", attempt: 1 } },
    { seq: 3, at, actor: "world", event: { type: "call.ended", callId: "q", disposition: "answered", transcript: "" } },
  ];

  it("an absurd number of delivery days is treated as not stated, so the supplier is asked again", () => {
    const s = replay([...base(), { seq: 4, at, actor: "llm", event: { type: "call.facts_extracted", callId: "q", facts: facts(null, 100000) } }])!;
    expect(s.suppliers.s04.status).toBe("retry");
  });

  it("a delivery 'date' that is not a date never reaches the calendar", () => {
    const events: StoredEvent[] = [
      ...base(),
      { seq: 4, at, actor: "llm", event: { type: "call.facts_extracted", callId: "q", facts: facts(null, 2) } },
      { seq: 5, at, actor: "system", event: { type: "fax.sent", to: { kind: "supplier", id: "s04" }, packet: "supplier_handoff", documentId: "d" } },
      { seq: 6, at, actor: "system", event: { type: "call.started", callId: "h", party: { kind: "supplier", id: "s04" }, purpose: "schedule_delivery", attempt: 1 } },
      { seq: 7, at, actor: "world", event: { type: "call.ended", callId: "h", disposition: "answered", transcript: "" } },
    ];
    for (const bad of ["Friday", "2027-02-30", "2031-01-01", "2026-01-01"]) {
      const s = replay([...events, { seq: 8, at, actor: "llm", event: { type: "call.facts_extracted", callId: "h", facts: facts(bad, null) } }])!;
      expect(s.handoff.deliveryDate, bad).toBeUndefined();
      expect(s.commitments.filter((c) => c.kind === "deliver_equipment"), bad).toEqual([]);
    }
    const ok = replay([...events, { seq: 8, at, actor: "llm", event: { type: "call.facts_extracted", callId: "h", facts: facts("2027-01-08", null) } }])!;
    expect(ok.handoff.deliveryDate).toBe("2027-01-08");
  });
});

describe("the case at a glance", () => {
  it("shows five finished steps on a delivered case and names the stuck one on an escalated case", async () => {
    const done = await runCase(SCENARIOS.baseline());
    expect(journey(done.state).map((s) => s.state)).toEqual(["done", "done", "done", "done", "done"]);
    expect(headline(done.state, null, null).status).toBe("delivered");

    const stuck = await runCase(SCENARIOS.pcpNeverAnswers());
    expect(journey(stuck.state).map((s) => [s.key, s.state])).toEqual([
      ["patient", "done"],
      ["supplier", "done"],
      ["order", "blocked"],
      ["handoff", "todo"],
      ["delivery", "todo"],
    ]);
    expect(headline(stuck.state, null, null).status).toBe("needs_human");
  });
});
