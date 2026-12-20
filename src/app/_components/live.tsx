"use client";
/**
 * Live calls in the browser: the switchboard (who answers each party), the
 * call card when a real call is ringing or running, and the poll that brings
 * a finished call back into the case. The browser only starts and ends the
 * audio; the transcript is read on the server from Vapi.
 */
import Vapi from "@vapi-ai/web";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { answerCall, chooseAnswerer, declineCall, linkCall, syncLive } from "../actions";
import { Popover } from "./controls";

export interface PartyOption {
  key: string;
  label: string;
  role: string;
}

const ANSWERERS = [
  { value: "script", label: "Script", hint: "A scripted answer, instantly. Free." },
  { value: "ai_voice", label: "AI voice", hint: "A real voice call between our agent and an AI persona. 1 to 2 minutes, a few cents." },
  { value: "browser", label: "Me", hint: "The call rings on this page and you play the part, using your microphone." },
] as const;

/** MOCK switchboard: for each party, who picks up when the agent calls. */
export function PhonesMenu({ parties, current }: { parties: PartyOption[]; current: Record<string, string> }) {
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const live = Object.values(current);
  const ai = live.filter((v) => v === "ai_voice").length;
  const me = live.filter((v) => v === "browser").length;
  const summary = ai + me === 0 ? "all scripted" : [ai && `${ai} AI voice`, me && `${me} you`].filter(Boolean).join(", ");

  const set = async (key: string, value: string) => {
    setPending(key);
    const r = await chooseAnswerer(key, value);
    setError(r.ok ? null : r.error);
    setPending(null);
  };

  return (
    <Popover
      width="w-[30rem]"
      button={
        <span className="min-w-0 truncate">
          <span className="text-ink-3">Phones </span>
          <span className="font-medium">{summary}</span>
        </span>
      }
    >
      {() => (
        <div>
          <p className="text-xs text-ink-2">Who picks up when the agent calls each party. Applies from the next call to them.</p>
          <dl className="mb-3 mt-2 space-y-0.5 text-xs text-ink-2">
            {ANSWERERS.map((a) => (
              <div key={a.value} className="flex gap-2">
                <dt className="w-16 shrink-0 font-semibold text-ink">{a.label}</dt>
                <dd>{a.hint}</dd>
              </div>
            ))}
          </dl>
          <ul className="border-t border-rule">
            {parties.map((p) => {
              const value = current[p.key] ?? "script";
              return (
                <li key={p.key} className="flex items-center justify-between gap-3 border-b border-rule py-1.5">
                  <span className="min-w-0 truncate">
                    <span className="font-medium">{p.label}</span> <span className="text-xs text-ink-3">{p.role}</span>
                  </span>
                  <span className={`flex shrink-0 overflow-hidden rounded-[3px] border border-ink/30 text-xs ${pending === p.key ? "opacity-50" : ""}`}>
                    {ANSWERERS.map((a) => (
                      <button
                        key={a.value}
                        type="button"
                        disabled={pending !== null}
                        aria-pressed={value === a.value}
                        onClick={() => value !== a.value && set(p.key, a.value)}
                        className={`border-l border-ink/30 px-2 py-0.5 first:border-l-0 ${value === a.value ? "bg-ink font-medium text-white" : "text-ink-2 hover:bg-wash"}`}
                      >
                        {a.label}
                      </button>
                    ))}
                  </span>
                </li>
              );
            })}
          </ul>
          {error && <p className="mt-2 text-xs text-bad">{error}</p>}
        </div>
      )}
    </Popover>
  );
}

type Phase = "ringing" | "connecting" | "talking" | "wrapping" | "error";

/** Seconds since this component appeared, as m:ss. Real time: a live call does not run on the case clock. */
function useElapsed(): string {
  const [s, setS] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setS((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, []);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function LiveCall({
  callId,
  provider,
  ringing,
  who,
  role,
  purpose,
  task,
}: {
  callId: string;
  provider: string;
  ringing: boolean;
  /** The party being called. */
  who: string;
  /** How to play them, e.g. "the front desk at the doctor's office". */
  role: string;
  purpose: string;
  /** What code told the voice agent to do on this call. */
  task: string;
}) {
  const [phase, setPhase] = useState<Phase>("ringing");
  const [error, setError] = useState<string | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const vapiRef = useRef<Vapi | null>(null);
  const elapsed = useElapsed();

  useEffect(() => () => void vapiRef.current?.stop(), []);

  async function answer() {
    setPhase("connecting");
    const r = await answerCall(callId);
    if (!r.ok) {
      setError(r.error);
      setPhase("error");
      return;
    }
    // A fresh client per call: the token is scoped to this call and expires in 15 minutes.
    const vapi = new Vapi(r.token);
    vapiRef.current = vapi;
    vapi.on("speech-start", () => setSpeaking(true));
    vapi.on("speech-end", () => setSpeaking(false));
    vapi.on("call-end", () => setPhase("wrapping"));
    vapi.on("error", (e: unknown) => {
      setError(typeof e === "object" && e && "message" in e ? String((e as { message: unknown }).message) : "Call error");
    });
    try {
      const call = await vapi.start(r.assistantId, { variableValues: r.variableValues });
      if (!call?.id) throw new Error("Vapi did not start the call");
      const linked = await linkCall(callId, call.id);
      if (!linked.ok) throw new Error(linked.error);
      setPhase("talking");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setPhase("error");
      void vapi.stop();
    }
  }

  const aiVoice = provider === "vapi-voice";
  const isRinging = !aiVoice && ringing && phase === "ringing";
  const elsewhere = !aiVoice && !ringing && phase === "ringing";

  const title = aiVoice
    ? `Live voice call with ${who}`
    : isRinging
      ? `Incoming call for ${who}`
      : phase === "connecting"
        ? "Connecting…"
        : phase === "talking"
          ? `You are on the call as ${who}`
          : phase === "wrapping"
            ? "Call ended"
            : phase === "error"
              ? "Could not connect"
              : `Call with ${who} in progress`;

  const line = aiVoice
    ? `Our voice agent is talking to an AI persona playing ${who}. The case clock waits; the transcript and recording appear in the activity feed when the call ends.`
    : isRinging
      ? `The agent is calling to ${purpose}. You play ${role}. Answer, allow the microphone, and say hello first, as they would.`
      : phase === "connecting"
        ? "Allow the microphone when your browser asks."
        : phase === "talking"
          ? speaking
            ? "The agent is speaking…"
            : "The agent is listening. If it is quiet, say hello."
          : phase === "wrapping"
            ? "Fetching the transcript from Vapi. The case carries on in a moment."
            : phase === "error"
              ? (error ?? "Unknown error")
              : elsewhere
                ? "Someone answered it in another tab. Waiting for it to end."
                : "";

  const white = "rounded-[3px] bg-white px-3 py-1.5 font-medium text-ink hover:bg-wash";
  const outline = "rounded-[3px] border border-white/50 px-3 py-1.5 text-white hover:bg-white/10";
  const blink = isRinging || aiVoice || (phase === "talking" && speaking);

  // The one inverted band on the page: a real call, in real time, is the thing to look at.
  return (
    <div className="bg-ink text-white">
      <div className="mx-auto flex max-w-[1480px] flex-wrap items-start gap-x-6 gap-y-3 px-6 py-3">
        <div className="min-w-0 flex-1 basis-96">
          <h2 className="flex items-center gap-2 text-[15px] font-semibold">
            <span className={`h-2 w-2 bg-white ${blink ? "animate-pulse" : "opacity-40"}`} />
            {title}
            {(aiVoice || phase === "talking") && <span className="font-mono text-xs font-normal text-white/60">{elapsed}</span>}
            {error && phase !== "error" && <span className="text-xs font-normal text-white/60">({error})</span>}
          </h2>
          <p className="mt-0.5 max-w-[80ch] text-white/80">{line}</p>
          <details className="mt-1.5 text-xs text-white/70">
            <summary className="cursor-pointer select-none underline decoration-white/40 underline-offset-2 hover:text-white">What the agent was told for this call</summary>
            <pre className="mt-2 max-h-56 max-w-[90ch] overflow-auto whitespace-pre-wrap border-l-2 border-white/30 pl-3 font-sans leading-relaxed text-white/90">{task}</pre>
          </details>
        </div>
        <div className="flex shrink-0 items-center gap-2 pt-0.5">
          {isRinging && (
            <>
              <button className={white} onClick={answer}>
                Answer
              </button>
              <button className={outline} onClick={() => declineCall(callId)}>
                Let it ring out
              </button>
            </>
          )}
          {phase === "talking" && (
            <button className={white} onClick={() => vapiRef.current?.stop()}>
              Hang up
            </button>
          )}
          {phase === "error" && (
            <button className={white} onClick={() => declineCall(callId)}>
              Let it ring out
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Re-render the page every few seconds, so changes made elsewhere appear.
 * While a live call is in progress, ask the server to check Vapi for its end.
 */
export function Poller({ live, ms = 3000 }: { live: boolean; ms?: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(async () => {
      if (document.visibilityState !== "visible") return;
      if (live) await syncLive();
      router.refresh();
    }, live ? 4000 : ms);
    return () => clearInterval(t);
  }, [router, ms, live]);
  return null;
}
