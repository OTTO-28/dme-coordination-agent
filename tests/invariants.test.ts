/**
 * Properties that must hold in every world, not only the named scenarios.
 *
 * Each run builds a random world (who picks up, who can serve her, how the
 * office and the suppliers misbehave), plays the case to the end on the real
 * engine, and checks the rules the design depends on. The seed is in the
 * test name, so a failure can be replayed exactly.
 *
 *   FUZZ_RUNS=300 pnpm test tests/invariants.test.ts   # a longer soak
 */
import { DateTime } from "luxon";
import { describe, expect, it } from "vitest";
import { POLICY } from "@/core/policy";
import { reduce } from "@/core/reduce";
import { ZONE } from "@/core/time";
import type { CaseState } from "@/core/types";
import { calls } from "@/engine/schema";
import { scenario } from "@/sim/scenarios";
import type { AfterHandoff, Pickup, SimOrderDefect, SupplierPersona, WorldConfig } from "@/sim/world";
import { replayed, runCase } from "./harness";

/** Small seeded generator (mulberry32), so every world is reproducible from its seed. */
function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(next() * xs.length)];
  return { chance: (p: number) => next() < p, pick, int: (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1)) };
}

function randomWorld(seed: number): WorldConfig {
  const r = rng(seed);
  const pickups = (): Pickup[] => Array.from({ length: r.int(1, 3) }, () => (r.chance(0.7) ? "human" : r.pick<Pickup>(["voicemail", "no_answer"])));
  const base = scenario();
  const suppliers: Record<string, Partial<SupplierPersona>> = {};
  for (const id of Object.keys(base.suppliers)) {
    const hasK0001 = r.chance(0.8);
    suppliers[id] = {
      pickup: pickups(),
      acceptingNew: r.chance(0.75),
      hasK0001,
      offersInstead: !hasK0001 && r.chance(0.5) ? "K0003" : undefined,
      servesZip: r.chance(0.85),
      acceptsAssignment: r.chance(0.8),
      deliveryDays: r.int(1, 6),
      vagueOnFirstCall: r.chance(0.2),
      afterHandoff: r.chance(0.6) ? "delivers" : r.pick<AfterHandoff>(["silent_at_handoff", "no_show", "late_once", "swaps_code"]),
    };
  }
  const defects = (): SimOrderDefect[] => (r.chance(0.3) ? [r.pick<SimOrderDefect>(["wrong_hcpcs", "missing_signature", "stamped_signature", "missing_order_date"])] : []);
  return scenario({
    suppliers,
    pcp: {
      pickup: pickups(),
      promisedDays: r.int(1, 3),
      actualDays: r.int(1, 4),
      lostPackets: r.chance(0.3) ? r.int(1, 4) : 0,
      orderDefects: [defects(), defects(), defects()],
      noteMissing: [r.chance(0.25) ? ["caneWalkerInsufficient"] : [], r.chance(0.1) ? ["homeAccess"] : [], []],
    },
    patient: {
      pickup: pickups(),
      weightUnder250: r.chance(0.9),
      canSelfPropelOrHasCaregiver: true,
      homeAccessOk: true,
      deductibleMet: r.pick([true, false, null]),
    },
  });
}

const RUNS = Number(process.env.FUZZ_RUNS ?? 24);
const FIRST_SEED = Number(process.env.FUZZ_SEED ?? 1);

describe(`in ${RUNS} random worlds`, () => {
  it.each(Array.from({ length: RUNS }, (_, i) => FIRST_SEED + i))("seed %i: the rules of the design hold", async (seed) => {
    const run = await runCase(randomWorld(seed));
    const { state, events } = run;
    const why = `seed ${seed}\n${run.trace.slice(-25).join("\n")}`;
    const open = state.escalations.filter((e) => e.status === "open").map((e) => e.kind);

    // 1. The case never stops silently: it ends delivered, or with a person asked. Never with an internal failure.
    expect(state.status === "delivered" || open.length > 0, why).toBe(true);
    expect(state.failedActions, why).toEqual([]);
    expect(state.escalations.map((e) => e.kind), why).not.toContain("system_error");

    // 2. The stored state is exactly what replaying the log gives.
    expect(replayed(run), why).toEqual(state);

    // 3. Qualifying calls never carry the patient's name: not in the brief, not in anything said.
    const rows = await run.engine.db.select().from(calls);
    for (const c of rows.filter((c) => c.purpose === "qualify"))
      expect(`${JSON.stringify(c.brief)} ${c.transcript ?? ""}`, why).not.toMatch(/Eleanor|Martinez/);

    // Fold the log once more, checking what was true at the moment of each event.
    let s: CaseState | null = null;
    let inFlight = 0;
    for (const e of events) {
      const ev = e.event;
      if (ev.type === "call.started") {
        // 4. Calls go out only in office hours, Chicago time.
        const t = DateTime.fromISO(e.at, { zone: ZONE });
        expect(t.weekday <= 5 && t.hour >= 9 && t.hour < 17, `${why}\ncall at ${t.toISO()}`).toBe(true);
        // 5. Never more qualifying calls in flight than the policy allows.
        if (ev.purpose === "qualify") expect(++inFlight, why).toBeLessThanOrEqual(POLICY.supplier.maxConcurrentCalls);
      }
      if (ev.type === "call.ended" && s?.calls[ev.callId]?.purpose === "qualify") inFlight--;
      if (ev.type === "fax.sent" && ev.packet === "supplier_handoff" && ev.to.kind === "supplier") {
        // 6. Paperwork reaches a supplier only once it passes every check, and only a supplier who said yes four times.
        expect(s!.order.stage, why).toBe("valid");
        expect(s!.order.signedOrder?.defects, why).toEqual([]);
        expect(s!.order.visitNote?.missing, why).toEqual([]);
        const f = s!.suppliers[ev.to.id].facts;
        expect([f.acceptingNewMedicare, f.stocksK0001, f.servesPatientZip, f.acceptsAssignment], why).toEqual(["yes", "yes", "yes", "yes"]);
        // 7. And never for a patient who said she is over the K0001 weight limit.
        expect(s!.patient.facts.weightUnder250Lb, why).not.toBe("no");
      }
      s = reduce(s, e);
    }

    // 8. A delivered case was delivered by a supplier that never proposed another billing code.
    if (state.status === "delivered") {
      const offered = state.suppliers[state.handoff.supplierId!].facts.offeredHcpcs;
      expect(offered === null || offered === undefined || offered === "K0001", why).toBe(true);
    }
  });
});
