/** The walkthrough page plays recorded runs. These keep the recordings, and what the page says about them, true. */
import { describe, expect, it } from "vitest";
import type { StoredEvent } from "@/core/types";
import { headline } from "@/ui/summary";
import { chart, frames, motions, turn, wanted } from "@/walkthrough/model";
import { RUN_NAMES, type RunName } from "@/walkthrough/names";
import recorded from "@/walkthrough/runs.json";
import { NOTE_CRITERIA, type OrderFields } from "@/core/facts";
import { validateOrder } from "@/core/rules/order";
import { ELEANOR } from "@/sim/fixtures";
import { ORDER_CHECKS } from "@/ui/describe";
import faxes from "@/walkthrough/faxes.json";
import { RULES } from "@/walkthrough/medicare";
import { recordFaxes, recordRuns } from "./record";

const RUNS = recorded as unknown as Record<RunName, StoredEvent[]>;
const end = (name: RunName) => frames(RUNS[name]).at(-1)!.s;

describe("walkthrough recordings", () => {
  it("are what the engine does today (if not: pnpm walkthrough:record, then re-read the page's text)", async () => {
    expect(JSON.parse(JSON.stringify(await recordRuns()))).toEqual(RUNS);
  });

  it("three of the five failures end in a delivery with nobody involved, two in one question for a person", () => {
    for (const name of ["baseline", "requestFallsInAHole", "supplierGoesSilent", "orderWrongCode"] as const) {
      expect(end(name).status, name).toBe("delivered");
      expect(end(name).escalations, name).toEqual([]);
    }
    expect(end("patientGoesQuiet").escalations.map((e) => e.kind)).toEqual(["patient_unreachable"]);
    expect(end("patientGoesQuiet").order.stage).toBe("valid");
    expect(end("noSupplierCanServe").escalations.map((e) => e.kind)).toEqual(["no_supplier"]);
  });

  it("the baseline takes eight days and calls nine suppliers", () => {
    const s = end("baseline");
    expect(Object.values(s.suppliers).filter((x) => x.attempts > 0)).toHaveLength(9);
    expect(Math.round((Date.parse(s.asOf) - Date.parse(s.openedAt)) / 86_400_000) + 1).toBe(8);
  });
});

describe("the text that says the order is signed", () => {
  const text = (name: RunName) => end(name).patient.sms.find((m) => m.kind === "order_signed")!.body;
  it("never says it is going to a supplier when it is not", () => {
    expect(text("baseline")).toMatch(/sending it to the supplier/);
    expect(text("noSupplierCanServe")).toMatch(/still looking for a supplier/);
    expect(text("patientGoesQuiet")).toMatch(/need a short call with you/);
  });
});

describe("walkthrough pictures", () => {
  it.each(RUN_NAMES)("%s: every call has an end, and overlapping calls never share a row", (name) => {
    const c = chart(frames(RUNS[name]));
    for (const b of c.bars) expect(b.to).toBeGreaterThan(b.from);
    for (const a of c.bars) for (const b of c.bars) if (a !== b && a.lane === b.lane && a.row === b.row) expect(a.to < b.from || b.to < a.from).toBe(true);
  });

  const at = (name: RunName, find: (e: StoredEvent["event"]) => boolean) => {
    const fr = frames(RUNS[name]);
    return turn(fr, fr.findIndex((f) => find(f.e.event)));
  };
  const moves = (t: ReturnType<typeof turn>) => Object.fromEntries(t.moves.map((m) => [m.key, m.move]));

  it("a fax number becomes a fax; a text already sent is never sent again", () => {
    const t = at("baseline", (e) => e.type === "call.facts_extracted" && "faxNumber" in e.facts);
    expect(moves(t)).toMatchObject({ "fax/pcp/1": "add", "sms/case_started": "done" });
    expect(t.result.map((r) => r.event.type)).toEqual(["fax.sent"]);
  });

  it("paperwork arriving on time cancels its deadline check", () => {
    const t = at("baseline", (e) => e.type === "document.received" && e.kind === "visit_note");
    expect(moves(t)["wake/commitment/c1"]).toBe("cancel");
    expect(t.result.map((r) => r.event)).toMatchObject([{ type: "document.extracted", kind: "visit_note" }]);
  });

  it("a missed date adds a call to the office", () => {
    const t = at("requestFallsInAHole", (e) => e.type === "commitment.broken");
    expect(moves(t)).toMatchObject({ "call/pcp/2/nudge_order": "add", "wake/commitment/c1": "ran" });
  });

  it("an untouched case says it is waiting for Play, not that it is working", () => {
    const [first, second] = frames(RUNS.baseline);
    const next = { text: "Call someone", dueAt: wanted(first.s)[0].dueAt };
    expect(headline(first.s, next, null).label).toBe("Ready to run");
    expect(headline(second.s, next, null).label).toBe("Working");
  });
});

describe("the moving picture", () => {
  const moves = (name: RunName) => {
    const fr = frames(RUNS[name]);
    return fr.flatMap((_, i) => motions(fr, i).map((m) => ({ ...m, type: fr[i].e.event.type })));
  };

  it.each(RUN_NAMES)("%s: every event after the opening moves something, and only between known places", (name) => {
    const fr = frames(RUNS[name]);
    const places = new Set(["agent", "patient", "pcp", "person", ...fr[0].s.callOrder]);
    fr.forEach((f, i) => {
      const ms = motions(fr, i);
      expect(ms.length > 0, f.e.event.type).toBe(i > 0);
      for (const m of ms) expect(places.has(m.from) && places.has(m.to), JSON.stringify(m)).toBe(true);
    });
  });

  it("the chair moves once, from the supplier that delivered it, and only when it was delivered", () => {
    const chair = (name: RunName) => moves(name).filter((m) => m.what === "chair").map((m) => m.from);
    expect(chair("baseline")).toEqual(["s04"]);
    expect(chair("supplierGoesSilent")).toEqual(["s08"]); // the reserve, not the one that went quiet
    expect(chair("patientGoesQuiet")).toEqual([]);
    expect(chair("noSupplierCanServe")).toEqual([]);
  });

  it("says what code concluded, not what the model said", () => {
    const read = (name: RunName, n: number) => moves(name).filter((m) => m.what === "read" && m.type === "document.extracted")[n];
    expect(read("orderWrongCode", 0)).toMatchObject({ label: "does not pass", outcome: "bad" });
    expect(read("baseline", 0)).toMatchObject({ label: "all six are there", outcome: "good" });
    expect(moves("noSupplierCanServe").filter((m) => m.what === "read" && m.label === "ruled out").length).toBeGreaterThan(5);
  });

  it("never has more than two supplier calls going at once, as the page says", () => {
    for (const name of RUN_NAMES)
      for (const { s } of frames(RUNS[name])) expect(Object.values(s.suppliers).filter((x) => x.status === "in_call").length).toBeLessThanOrEqual(2);
  });
});

describe("the Medicare page and the fax samples", () => {
  it("counts what the code checks", () => {
    const n = Object.fromEntries(RULES.map((r) => [r.id, r]));
    expect(RULES.map((r) => r.n)).toEqual([6, 5, 4, 13, 1]);
    expect(n.order.items).toHaveLength(ORDER_CHECKS.length);
    expect(n.note.items).toHaveLength(NOTE_CRITERIA.length);
    expect(n.cost.items.map((i) => i.head).join(" ")).toBe("$7.09 a month $5.32 a month $74.42 in all $292 deductible first");
    expect(n.cost.ask.a).toContain("$308.02");
  });

  it("shows the faxes the engine really produces (run `pnpm walkthrough:record` after a deliberate change)", async () => {
    const { samples, pdfs } = await recordFaxes();
    expect(samples).toEqual(faxes);
    expect(Object.keys(pdfs)).toEqual(["order", "note", "stamped"]);
  });

  it("the good order passes and the stamped one is sent back for the stamp", () => {
    const fields = (id: string) => (faxes.find((f) => f.id === id)!.content as unknown as { truth: OrderFields }).truth;
    expect(validateOrder(fields("order"), ELEANOR)).toEqual([]);
    expect(validateOrder(fields("stamped"), ELEANOR)).toEqual(["stamped_signature"]);
  });
});
