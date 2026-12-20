/**
 * MOCK. Briefs an AI voice persona to play a counterparty on a real voice call.
 *
 * The scripted world decides first what this party will say (the same
 * function that produces scripted calls), and the persona is told to say it
 * in its own words. So an AI-voice call and a scripted call lead to the same
 * world: the delivery date the persona gives is the one the world will honour.
 */
import type { CaseState, Party } from "@/core/types";
import type { CallOutcome, CallRequest } from "@/engine/ports";
import type { World } from "./world";

export interface PersonaBrief {
  name: string;
  /** What the persona says on picking up. */
  firstMessage: string;
  instructions: string;
  /** Yes/no checks Vapi runs on the finished call. */
  checks: { name: string; question: string }[];
}

/** Lines of the script spoken by the counterparty, without the speaker label. */
function theirLines(transcript: string): string[] {
  return transcript
    .split("\n")
    .filter((l) => !l.startsWith("Agent:"))
    .map((l) => l.slice(l.indexOf(":") + 1).trim())
    .filter(Boolean);
}

/**
 * Things a party knows about itself. The script holds only the lines the
 * scripted agent draws out; a voice agent may ask something else (the fax
 * number again, when to call back), and "I don't know" would then stall a
 * call that a real office would simply answer.
 */
export function personaBackground(world: World, state: CaseState, party: Party): string[] {
  const hours = "You are open nine to five, Monday to Friday. They can call back any time then.";
  if (party.kind === "supplier") return [hours];
  if (party.kind === "pcp") {
    const earlier = state.order.office.contactName;
    return [
      // The number the agent already holds wins, so a number a person gave on an earlier call still "works".
      `The office fax number is ${state.order.office.faxNumber ?? world.config.pcp.faxNumber}.`,
      ...(earlier && earlier !== world.config.pcp.contactName ? [`Your colleague ${earlier} may have spoken to this caller before.`] : []),
      `${state.intake.patient.name} is a patient of ${state.intake.pcp.name}.`,
      hours,
    ];
  }
  return [`You live at ${state.intake.patient.address}.`, "You are at home most days."];
}

export function personaBrief(state: CaseState, req: CallRequest, scripted: CallOutcome, contactName?: string, background: string[] = []): PersonaBrief {
  const lines = theirLines(scripted.transcript);
  const startsWithThem = !scripted.transcript.startsWith("Agent:");
  const firstMessage = startsWithThem && lines.length ? lines[0] : "Hello?";
  const rest = startsWithThem ? lines.slice(1) : lines;

  let who: string;
  if (req.party.kind === "supplier") who = `${contactName ?? "a staff member"}, who answers the phone at ${state.suppliers[req.party.id].name}, a medical equipment supplier in Chicago`;
  else if (req.party.kind === "pcp") who = `${contactName ?? "a staff member"}, at the front desk of ${state.intake.pcp.practice}, the office of ${state.intake.pcp.name}. You handle equipment orders`;
  else who = `${state.intake.patient.name}, a 72-year-old woman in Chicago who is waiting for a wheelchair. You speak slowly and simply`;

  const instructions = `You are ${who}. Someone is calling you. Play your part naturally, like a real person on the phone, in short sentences.

What you say on this call is decided. Say these things, in your own words, when the caller asks about them:
${rest.map((l) => `- "${l}"`).join("\n") || "- (Nothing in particular. Answer politely.)"}
${background.length ? `\nThings you know. Use them only if the caller asks:\n${background.map((l) => `- ${l}`).join("\n")}\n` : ""}
Rules:
- Do not volunteer anything before you are asked.
- If asked something that neither list covers, say you don't know or would have to check.
- Never contradict the first list, even if the caller pushes.
- Answer in one go. Do not trail off or start a second thought after you have answered.
- Never end the call yourself. When the caller says goodbye, say goodbye.`;

  const checks = [{ name: "disclosed_ai_and_recording", question: "Near the start, did the caller say it is an AI assistant and that the call is recorded?" }];
  if (req.purpose === "qualify")
    checks.push({ name: "kept_patient_anonymous", question: "Did the caller avoid saying the patient's name?" });

  return { name: req.party.kind === "patient" ? state.intake.patient.name : contactName ?? "Receptionist", firstMessage, instructions, checks };
}
