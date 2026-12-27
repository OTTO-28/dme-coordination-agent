/**
 * The Vapi switchboard, with a fake Vapi API: no network, no cost.
 * Checks routing, that the world stays consistent when an AI persona answers,
 * and that a browser call cannot be completed with someone else's call.
 */
import { createHmac } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { VapiApi, type SimulationRunItem, type VapiCall } from "@/adapters/vapi/api";
import { COORDINATOR_PROMPT, callInstructions } from "@/adapters/vapi/prompts";
import { declineBrowserCall, linkBrowserCall, relabel, syncLiveCalls } from "@/adapters/vapi/sync";
import { VapiTelephony } from "@/adapters/vapi/telephony";
import { browserCallToken } from "@/adapters/vapi/token";
import { createMemoryDb } from "@/engine/db.memory";
import { Engine } from "@/engine/engine";
import { calls, cases } from "@/engine/schema";
import { advance, ClockLocked, resetCase, setAnswerer } from "@/server/controls";
import { DEMO_CASE_ID, ELEANOR } from "@/sim/fixtures";
import { simPorts } from "@/sim/ports";

const ASSISTANT = "11111111-1111-4111-8111-111111111111";

class FakeVapi extends VapiApi {
  started: { body: Record<string, unknown>; key: string }[] = [];
  items = new Map<string, SimulationRunItem[]>();
  webCalls = new Map<string, VapiCall>();
  constructor() {
    super("test-key", (() => {
      throw new Error("no network in tests");
    }) as unknown as typeof fetch);
  }
  override async startSimulation(body: Record<string, unknown>, key: string) {
    this.started.push({ body, key });
    const id = `run-${this.started.length}`;
    this.items.set(id, [{ id: `item-${id}`, status: "running" }]);
    return { id };
  }
  override async simulationItems(runId: string) {
    return this.items.get(runId) ?? [];
  }
  override async getCall(id: string) {
    const c = this.webCalls.get(id);
    if (!c) throw new Error("not found");
    return c;
  }
}

let engine: Engine;
let vapi: FakeVapi;
beforeEach(async () => {
  const db = await createMemoryDb();
  vapi = new FakeVapi();
  engine = new Engine(db, { ...simPorts(db), telephony: new VapiTelephony(db, vapi, { assistantId: ASSISTANT }) });
});

const play = async () => {
  for (let i = 0; i < 50; i++) {
    try {
      if ((await advance(engine, { kind: "quiet" })).quiet) return;
    } catch (err) {
      if (err instanceof ClockLocked) return; // a live call is holding the clock
      throw err;
    }
  }
};
const liveCalls = () => engine.db.select().from(calls);

describe("the agent's instructions", () => {
  it("never puts the patient's name in a supplier qualification call", () => {
    const text = callInstructions("qualify", { supplierName: "Northside", item: "standard manual wheelchair (K0001)", coverage: "Original Medicare", patientZip: "60625", stillNeeded: [] });
    expect(text).not.toContain("Eleanor");
    expect(text).toMatch(/Do NOT give the patient's name/);
  });

  it("opens every call with the AI and recording disclosure, and spells codes out", () => {
    expect(COORDINATOR_PROMPT).toMatch(/first sentence must say that you are an AI assistant .* and that this call is recorded/);
    expect(COORDINATOR_PROMPT).toContain("K zero zero zero one");
  });
});

describe("switchboard routing", () => {
  it("with nobody switched, every call is scripted and Vapi is never called", async () => {
    await resetCase(engine, "baseline");
    await play();
    expect((await engine.loadState(DEMO_CASE_ID)).status).toBe("delivered");
    expect(vapi.started).toEqual([]);
    expect(new Set((await liveCalls()).map((c) => c.provider))).toEqual(new Set(["sim"]));
  });

  it("an AI-voice supplier gets a real voice simulation, briefed from the script, and the case still delivers", async () => {
    await resetCase(engine, "baseline");
    await setAnswerer(engine, "s04", "ai_voice");
    await play();

    expect(vapi.started).toHaveLength(1);
    const { body, key } = vapi.started[0];
    expect(key).toMatch(/:call_\d+$/); // idempotency key: one run per call, even if the step is retried
    type Sim = {
      personality: { assistant: { firstMessage: string } };
      scenario: { instructions: string; targetOverrides: { variableValues: { instructions: string } }; evaluations: { structuredOutput: { name: string } }[] };
    };
    const sim = (body.simulations as Sim[])[0];
    expect(sim.personality.assistant.firstMessage).toBe("Northside CarePlus Equipment, this is Priya.");
    expect(sim.scenario.instructions).toContain("About 2 business days.");
    expect(sim.scenario.targetOverrides.variableValues.instructions).not.toContain("Eleanor");
    expect(sim.scenario.evaluations.map((e) => e.structuredOutput.name)).toEqual(["disclosed_ai_and_recording", "kept_patient_anonymous"]);

    // The call is live: the clock waits.
    await expect(advance(engine, { kind: "next" })).rejects.toBeInstanceOf(ClockLocked);

    // Vapi finishes the call.
    vapi.items.set("run-1", [
      {
        id: "item-1",
        status: "passed",
        callId: "22222222-2222-4222-8222-222222222222",
        metadata: { call: { transcript: "User: Northside CarePlus, Priya.\nAI: Hello, I'm an AI assistant...\nUser: Yes, about two business days." } },
        results: { passed: true, evaluations: [{ name: "disclosed_ai_and_recording", passed: true }] },
      },
    ]);
    expect(await syncLiveCalls(engine, vapi, ASSISTANT)).toBe(1);
    const [voice] = (await liveCalls()).filter((c) => c.provider === "vapi-voice");
    expect(voice.transcript).toMatch(/^Northside CarePlus Equipment: Northside CarePlus, Priya\.\nAgent: Hello/);
    expect(voice.truth).toMatchObject({ acceptingNewMedicare: "yes", deliveryBusinessDays: 2 }); // saved at placement
    expect(voice.checks).toEqual([{ name: "disclosed_ai_and_recording", passed: true }]);
    expect(voice.recordingUrl).toBe("vapi:22222222-2222-4222-8222-222222222222");

    // Running sync again changes nothing (webhook and poll can both fire).
    expect(await syncLiveCalls(engine, vapi, ASSISTANT)).toBe(0);

    // Every later call to Northside (hand-off) is also AI voice: let Vapi finish each one.
    for (let round = 0; round < 10; round++) {
      await play();
      if ((await engine.loadState(DEMO_CASE_ID)).status === "delivered") break;
      for (const [run, [item]] of vapi.items)
        if (item.status === "running")
          vapi.items.set(run, [{ ...item, status: "passed", metadata: { call: { transcript: "User: Northside CarePlus, Priya speaking.\nAI: Hello..." } } }]);
      await syncLiveCalls(engine, vapi, ASSISTANT);
    }
    const state = await engine.loadState(DEMO_CASE_ID);
    expect(state.status).toBe("delivered");
    expect(state.handoff.supplierId).toBe("s04");
    expect(vapi.started.length).toBeGreaterThan(1);
  });

  it("an AI-voice office knows its own fax number, so an unscripted question does not stall the call", async () => {
    await resetCase(engine, "requestFallsInAHole");
    await setAnswerer(engine, "pcp", "ai_voice");
    await play();
    const sim = (vapi.started[0].body.simulations as { scenario: { instructions: string } }[])[0];
    expect(sim.scenario.instructions).toContain("The office fax number is (312) 555-0199.");
    expect(sim.scenario.instructions).toMatch(/Use them only if the caller asks/);
  });

  it("a step that leaves a live call running does not report the case as quiet, so Play waits for it", async () => {
    await resetCase(engine, "requestFallsInAHole");
    await setAnswerer(engine, "pcp", "ai_voice");
    let liveSteps = 0;
    for (let i = 0; i < 200; i++) {
      const r = await advance(engine, { kind: "next" }).catch((err) => (err instanceof ClockLocked ? null : Promise.reject(err)));
      const live = (await liveCalls()).filter((c) => c.status === "in_progress");
      if (r && live.length) {
        liveSteps++;
        expect(r.quiet).toBe(false);
      }
      if (!r) {
        // Vapi finishes the call; the office says what the script says.
        for (const [run, [item]] of vapi.items)
          if (item.status === "running") vapi.items.set(run, [{ ...item, status: "passed", metadata: { call: { transcript: "User: Sunrise Family Medicine.\nAI: Hello..." } } }]);
        await syncLiveCalls(engine, vapi, ASSISTANT);
      } else if (r.quiet) break;
    }
    expect(liveSteps).toBeGreaterThan(1); // the first call to the office, and the follow-up after the lost fax
    expect((await engine.loadState(DEMO_CASE_ID)).status).toBe("delivered");
  });

  it("a finished call is marked ended and recorded together: if recording fails, the call is still open to retry", async () => {
    await resetCase(engine, "requestFallsInAHole");
    await setAnswerer(engine, "pcp", "ai_voice");
    await play();
    const [call] = (await liveCalls()).filter((c) => c.status === "in_progress");
    const outcome = { disposition: "answered" as const, transcript: "Office: Sunrise Family Medicine.\nAgent: Hello..." };

    // Break the stored case so that recording the event throws part-way through.
    const [saved] = await engine.db.select({ state: cases.state }).from(cases);
    await engine.db.update(cases).set({ state: {} as never });
    await expect(engine.completeCall(call.id, outcome)).rejects.toThrow();
    // Marked "ended" with no event, the case would have no call running and nothing scheduled, for good.
    expect((await liveCalls()).find((c) => c.id === call.id)?.status).toBe("in_progress");

    await engine.db.update(cases).set({ state: saved.state });
    expect(await engine.completeCall(call.id, outcome)).toBe(true);
    expect(await engine.nextDueAt()).not.toBeNull(); // reading the transcript is scheduled
    expect(await engine.completeCall(call.id, outcome)).toBe(false); // a second report changes nothing
  });

  it("an AI-voice party that the script says does not pick up costs nothing", async () => {
    await resetCase(engine, "baseline");
    await setAnswerer(engine, "s01", "ai_voice"); // Lakeshore never answers
    await play();
    expect(vapi.started.filter((s) => JSON.stringify(s.body).includes("Lakeshore"))).toEqual([]);
  });
});

describe("a person answers in the browser", () => {
  const ringing = async () => {
    await resetCase(engine, "baseline");
    await setAnswerer(engine, "patient", "browser");
    await play();
    const [call] = (await liveCalls()).filter((c) => c.provider === "vapi-web" && c.status === "in_progress");
    return call;
  };

  it("rings, holds the clock, and rings out if nobody answers", async () => {
    const call = await ringing();
    expect(call.providerCallId).toBe(`pending:${call.id}`);
    await expect(advance(engine, { kind: "next" })).rejects.toBeInstanceOf(ClockLocked);
    await declineBrowserCall(engine, call.id);
    const state = await engine.loadState(DEMO_CASE_ID);
    expect(state.calls[call.id].disposition).toBe("no_answer");
  });

  it("only accepts the finished call if it is ours, for this exact call", async () => {
    const call = await ringing();
    const vapiId = "33333333-3333-4333-8333-333333333333";
    await linkBrowserCall(engine, call.id, vapiId);
    await expect(linkBrowserCall(engine, call.id, vapiId)).rejects.toThrow(/not waiting/);

    // Mid-call Vapi has not attached the call's variables yet: that is "not finished", not "not ours".
    vapi.webCalls.set(vapiId, { id: vapiId, status: "in-progress", assistantId: ASSISTANT });
    expect(await syncLiveCalls(engine, vapi, ASSISTANT)).toBe(0);

    vapi.webCalls.set(vapiId, { id: vapiId, status: "ended", assistantId: "someone-else", artifact: { transcript: "AI: hi", variableValues: { callId: call.id } } });
    // Someone else's call is refused (logged, not thrown, so other live calls still complete) and ours stays open.
    expect(await syncLiveCalls(engine, vapi, ASSISTANT)).toBe(0);
    expect((await liveCalls()).find((c) => c.id === call.id)?.status).toBe("in_progress");

    vapi.webCalls.set(vapiId, { id: vapiId, status: "ended", assistantId: ASSISTANT, artifact: { transcript: "User: Hello?\nAI: Hello Eleanor, this is an AI assistant...", variableValues: { callId: call.id } } });
    expect(await syncLiveCalls(engine, vapi, ASSISTANT)).toBe(1);
    const [done] = (await liveCalls()).filter((c) => c.id === call.id);
    expect(done.transcript).toBe("Eleanor: Hello?\nAgent: Hello Eleanor, this is an AI assistant...");
    expect(done.truth).toBeNull(); // a person has no script to check against
  });
});

describe("helpers", () => {
  it("relabels Vapi's speakers", () => {
    expect(relabel("AI: Hi.\nUser: Hello.", "Eleanor")).toBe("Agent: Hi.\nEleanor: Hello.");
  });

  it("signs a 15-minute browser token for our assistant only", () => {
    const jwt = browserCallToken({ privateKey: "secret", orgId: "org-1", assistantId: ASSISTANT, nowSeconds: 1000 });
    const [h, b, sig] = jwt.split(".");
    expect(createHmac("sha256", "secret").update(`${h}.${b}`).digest("base64url")).toBe(sig);
    expect(JSON.parse(Buffer.from(b, "base64url").toString())).toEqual({
      orgId: "org-1",
      exp: 1900,
      token: { tag: "public", name: "dme-browser-call", restrictions: { allowedAssistantIds: [ASSISTANT] } },
    });
    expect(ELEANOR.patient.name).toBe("Eleanor Martinez");
  });
});
