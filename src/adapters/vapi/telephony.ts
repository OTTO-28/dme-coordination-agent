/**
 * Telephony through Vapi, behind the same port as the simulated phone.
 *
 * A switchboard (MOCK: the demo's setting, stored with the simulated world)
 * says who answers each party's phone:
 * - script: the scripted persona answers instantly (delegates to SimTelephony)
 * - ai_voice: a Vapi Voice Simulation. Our saved coordinator assistant calls
 *   an AI persona over a real voice connection. The scripted world decides
 *   first whether anyone picks up and what they will say; the persona is
 *   briefed with that, so the rest of the simulated world stays consistent.
 * - browser: a person answers in a browser tab with the Vapi Web SDK. The
 *   call rings until they pick up; the browser starts the Vapi call.
 *
 * Every live call ends the same way: sync.ts reads the finished call from Vapi
 * and hands the transcript to engine.completeCall.
 */
import { eq } from "drizzle-orm";
import { addMinutes } from "@/core/time";
import type { Db } from "@/engine/db";
import type { CallPlacement, CallRequest, EffectContext, Telephony } from "@/engine/ports";
import { cases } from "@/engine/schema";
import { personaBackground, personaBrief } from "@/sim/personas";
import { SimTelephony } from "@/sim/ports";
import { partyKey, simulateCall, type Answerer, type World } from "@/sim/world";
import type { VapiApi } from "./api";
import { callInstructions, partyLabel } from "./prompts";

export interface VapiConfig {
  assistantId: string;
  /** Model and voice the AI persona uses. */
  personaModel?: string;
  personaVoice?: string;
}

/** What the saved coordinator assistant needs for one call. Sent as variableValues only. */
export function callVariables(caseId: string, req: Pick<CallRequest, "callId" | "party" | "purpose" | "brief">) {
  return {
    caseId,
    callId: req.callId,
    partyName: partyLabel(req.party, req.brief),
    instructions: callInstructions(req.purpose, req.brief),
  };
}

export class VapiTelephony implements Telephony {
  readonly name = "switchboard";
  private readonly sim: SimTelephony;

  constructor(
    private readonly db: Db,
    private readonly api: VapiApi,
    private readonly config: VapiConfig,
  ) {
    this.sim = new SimTelephony(db);
  }

  private async world(caseId: string): Promise<World> {
    const [row] = await this.db.select({ world: cases.world }).from(cases).where(eq(cases.id, caseId));
    if (!row?.world) throw new Error(`Case ${caseId} has no simulated world`);
    return row.world as World;
  }

  async place(ctx: EffectContext, req: CallRequest): Promise<CallPlacement> {
    const world = await this.world(ctx.caseId);
    const answerer: Answerer = world.switchboard?.[partyKey(req.party)] ?? "script";

    if (answerer === "script") return { ...(await this.sim.place(ctx, req)), provider: "sim" };

    if (answerer === "browser")
      // Rings until a person answers in the browser; nothing to start yet.
      return { status: "in_progress", provider: "vapi-web", providerCallId: `pending:${req.callId}` };

    // ai_voice: the scripted world decides what happens, exactly as for a scripted call.
    const scripted = simulateCall(world, ctx.state, req, ctx.now);
    await this.db.update(cases).set({ world }).where(eq(cases.id, ctx.caseId));
    if (scripted.disposition !== "answered")
      // Nobody picks up: no Vapi call to place. The scripted no-answer stands, a minute later on the case clock.
      return { status: "in_progress", provider: "sim", providerCallId: `sim-${req.callId}`, simulated: { at: addMinutes(ctx.now, 1), outcome: scripted } };

    const contact =
      req.party.kind === "supplier" ? world.config.suppliers[req.party.id]?.contactName : req.party.kind === "pcp" ? world.config.pcp.contactName : undefined;
    const persona = personaBrief(ctx.state, req, scripted, contact, personaBackground(world, ctx.state, req.party));
    const run = await this.api.startSimulation(
      {
        simulations: [
          {
            type: "simulation",
            name: `${ctx.caseId} ${req.callId} ${req.purpose}`,
            scenario: {
              name: `${persona.name}: ${req.purpose}`,
              instructions: persona.instructions,
              targetOverrides: { variableValues: callVariables(ctx.caseId, req) },
              evaluations: persona.checks.map((c) => ({
                structuredOutput: { name: c.name, schema: { type: "boolean", description: c.question } },
                comparator: "=",
                value: true,
              })),
            },
            personality: {
              name: persona.name,
              assistant: {
                model: {
                  provider: "openai",
                  model: this.config.personaModel ?? "gpt-4.1-mini",
                  messages: [{ role: "system", content: persona.instructions }],
                },
                voice: { provider: "vapi", voiceId: this.config.personaVoice ?? "Savannah" },
                firstMessage: persona.firstMessage,
                firstMessageMode: "assistant-speaks-first",
                maxDurationSeconds: 300,
              },
            },
          },
        ],
        target: { type: "assistant", assistantId: this.config.assistantId },
        transport: { provider: "vapi.websocket" },
        iterations: 1,
      },
      `${world.nonce ?? ctx.caseId}:${req.callId}`,
    );
    return { status: "in_progress", provider: "vapi-voice", providerCallId: run.id, truth: scripted.truth };
  }
}
