/**
 * Gemini rewords a patient text message that code has already written.
 *
 * The fixed template (sim/ports TemplateWriter) carries the facts. The model
 * only makes it read more warmly for a 72-year-old; checkWording then insists
 * every figure, date, phone number and name came through unchanged and no
 * number was added. On any doubt, or any error, the template goes out.
 */
import { z } from "zod";
import { checkWording } from "@/core/rules/wording";
import type { CaseState, SmsKind } from "@/core/types";
import type { Writer } from "@/engine/ports";
import type { GeminiClient } from "./client";

const SYSTEM = `You reword a text message from a patient advocacy service to a 72-year-old patient on Medicare.
Make it warm, plain and easy to read. Short sentences. No jargon, no emojis, no exclamation marks beyond one.
Keep every number, dollar amount, date, phone number and name exactly as written, character for character.
Do not add any fact, number, promise or advice that is not in the original. Do not remove any fact.
Return only the reworded message.`;

const Reworded = z.object({ text: z.string() });

export interface WordingLog {
  kind: SmsKind;
  used: "llm" | "template";
  problems: string[];
}

export class GeminiWriter implements Writer {
  /** The last few decisions, for the demo's diagnostics and for tests. */
  readonly log: WordingLog[] = [];

  constructor(
    private readonly client: GeminiClient,
    private readonly template: Writer,
  ) {}

  async sms(kind: SmsKind, facts: Record<string, unknown>, state: CaseState): Promise<string> {
    const fixed = await this.template.sms(kind, facts, state);
    // Names and dates the template actually says must survive; facts it does not use are irrelevant.
    const mustKeep = [state.intake.patient.name.split(" ")[0], ...Object.values(facts).filter((v): v is string => typeof v === "string")].filter(
      (v) => /[A-Z]/.test(v) && fixed.includes(v),
    );
    try {
      const raw = await this.client.generate({ system: SYSTEM, parts: [{ text: fixed }], schema: Reworded });
      const candidate = Reworded.parse(raw).text.trim();
      const check = checkWording(fixed, candidate, mustKeep, Math.max(320, Math.round(fixed.length * 1.25)));
      this.record({ kind, used: check.ok ? "llm" : "template", problems: check.problems });
      return check.ok ? candidate : fixed;
    } catch (err) {
      this.record({ kind, used: "template", problems: [err instanceof Error ? err.message : String(err)] });
      return fixed;
    }
  }

  private record(entry: WordingLog) {
    this.log.push(entry);
    if (this.log.length > 50) this.log.shift();
    if (entry.used === "template") console.warn(`[writer] ${entry.kind}: kept the template (${entry.problems.join("; ")})`);
  }
}
