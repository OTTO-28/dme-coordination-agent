"use client";
/** One event's trip round the loop, with the real event, the real state change and the real work table. */
import { useMemo, useState, type CSSProperties } from "react";
import type { StoredEvent } from "@/core/types";
import { describeEvent } from "@/ui/describe";
import { frames, turn, type Move } from "@/walkthrough/model";
import type { RunName } from "@/walkthrough/names";
import recorded from "@/walkthrough/runs.json";
import { Choices, mainButton, plainButton, useBeat } from "./beat";
import { Traveller } from "./glyphs";

const RUNS = recorded as unknown as Record<RunName, StoredEvent[]>;

type Sample = { id: string; label: string; run: RunName; find: (e: StoredEvent) => boolean; say: string };
export const SAMPLES: Sample[] = [
  {
    id: "fax-number",
    label: "The office gives its fax number",
    run: "baseline",
    find: ({ event: e }) => e.type === "call.facts_extracted" && "faxNumber" in e.facts,
    say: "Maria said the number on the phone. Three fields later, the order is on its way to her.",
  },
  {
    id: "on-time",
    label: "The signed order arrives",
    run: "baseline",
    find: ({ event: e }) => e.type === "document.received" && e.kind === "visit_note",
    say: "Both pages are in, so the promise is kept. The deadline check is no longer wanted, and it is cancelled by not being asked for.",
  },
  {
    id: "missed",
    label: "A promised date passes",
    run: "requestFallsInAHole",
    find: ({ event: e }) => e.type === "commitment.broken",
    say: "Nothing arrived. That is an event too, and it wants a call to the office when it next opens.",
  },
  {
    id: "wrong-code",
    label: "A supplier offers another chair",
    run: "baseline",
    find: ({ event: e }) => e.type === "call.facts_extracted" && "offeredHcpcs" in e.facts && e.facts.offeredHcpcs === "K0003",
    say: "The model reports K0003. Code rules the supplier out and wants the next one called.",
  },
];

const STAGES = [
  { title: "Something happens", sub: "An event is added to the log. It is never edited." },
  { title: "Reduce", sub: "Fold the event into the case state and apply the rules." },
  { title: "Decide", sub: "From state and time, list all the work that should be pending." },
  { title: "Reconcile", sub: "Compare that list with the work table, by key." },
  { title: "Act", sub: "Run what is due. The result is a new event." },
];

const MOVE: Record<Move, { sign: string; label: string; cls: string }> = {
  add: { sign: "+", label: "insert", cls: "font-semibold text-ok" },
  cancel: { sign: "−", label: "cancel", cls: "font-semibold text-bad" },
  wait: { sign: "=", label: "already waiting", cls: "text-ink-2" },
  done: { sign: "✓", label: "already ran, never again", cls: "text-ink-3" },
  ran: { sign: "✓", label: "this is what just ran", cls: "text-ink-3" },
};

/** Long values and bookkeeping make the diff hard to read from the back of a room. */
const clip = (v: string, n = 60) => (v.length > n ? `${v.slice(0, n).trimEnd()}…` : v);

export function Loop() {
  const [id, setId] = useState(SAMPLES[0].id);
  const [stage, setStage] = useState(0);
  const sample = SAMPLES.find((s) => s.id === id)!;
  const t = useMemo(() => {
    const fr = frames(RUNS[sample.run]);
    return turn(fr, fr.findIndex((f) => sample.find(f.e)));
  }, [sample]);

  useBeat(() => {
    if (stage >= 4) return false;
    setStage(stage + 1);
    return true;
  });

  const moved = t.changes.filter((c) => c.before !== c.after);
  // The answers themselves are already on show in step 1; list what the rules did with them.
  const copied = moved.filter((c) => c.path.includes(".facts.") && c.after !== "unknown" && !c.path.endsWith(".summary")).length;
  const changes = moved.filter((c) => !c.path.includes(".facts."));
  const e = t.event.event;
  const payload =
    e.type === "call.facts_extracted"
      ? Object.entries(e.facts).filter(([k, v]) => v !== null && v !== "unknown" && k !== "summary")
      : Object.entries(e).filter(([k]) => k !== "type");

  const mono = "break-words font-mono text-[11.5px] leading-[1.5]";
  const body = [
    <div key="0" className={mono}>
      <p className="text-ink-3">#{t.event.seq}</p>
      <p className="font-semibold">{e.type}</p>
      {payload.map(([k, v]) => (
        <p key={k}>
          <span className="text-ink-3">{k}:</span> <span className={t.event.actor === "llm" ? "text-model" : ""}>{typeof v === "object" ? JSON.stringify(v) : String(v)}</span>
        </p>
      ))}
    </div>,
    <ul key="1" className={`${mono} space-y-1.5`}>
      {changes.map((c) => (
        <li key={c.path}>
          <span className="text-ink-2">{c.path}</span>
          <br />
          <span className="text-ink-3">{clip(c.before, 24)}</span> → <span className="font-semibold">{clip(c.after)}</span>
        </li>
      ))}
      {copied > 0 && <li className="font-sans text-ink-3">and the {copied} answers from step 1 are stored</li>}
    </ul>,
    <ul key="2" className={`${mono} space-y-1.5`}>
      {t.wanted.map((w) => (
        <li key={w.key}>{w.key}</li>
      ))}
    </ul>,
    <ul key="3" className={`${mono} space-y-1.5`}>
      {t.moves.map((m) => (
        <li key={m.key} className={MOVE[m.move].cls}>
          {MOVE[m.move].sign} {m.key}
          <br />
          <span className="pl-3 font-sans text-[11.5px] font-normal">{MOVE[m.move].label}</span>
        </li>
      ))}
    </ul>,
    <ul key="4" className="space-y-2 text-[13px]">
      {t.result.map((r) => (
        <li key={r.seq}>
          <span className={mono}>
            <span className="text-ink-3">#{r.seq}</span> <span className="font-semibold">{r.event.type}</span>
          </span>
          <br />
          {describeEvent(t.after, r.event).title}
        </li>
      ))}
      <li className="text-ink-3">Each new event starts the loop again.</li>
    </ul>,
  ];

  return (
    <div>
      <div className="mb-4 text-[13px]">
        <Choices label="Pick an event" value={id} onChange={(v) => { setId(v); setStage(0); }} options={SAMPLES.map((s) => ({ value: s.id, label: s.label }))} />
      </div>
      <p className="mb-5 text-[14px] text-ink-2">{sample.say}</p>

      <div className="overflow-x-auto">
        <ol className="grid min-w-[980px] grid-cols-5 gap-x-7">
          {STAGES.map((g, i) => (
            <li key={g.title} className="relative">
              <button
                type="button"
                onClick={(ev) => { if (ev.detail) ev.currentTarget.blur(); setStage(i); }}
                aria-current={i === stage ? "step" : undefined}
                className={`block w-full border-t-4 pt-2 text-left ${i < stage ? "border-ink" : i === stage ? "border-link" : "border-rule"}`}
              >
                <span className="font-mono text-xs text-ink-3">{i + 1}</span>
                <span className={`block text-[16px] font-semibold ${i > stage ? "text-ink-3" : ""}`}>{g.title}</span>
                <span className="block min-h-[3.6em] text-xs text-ink-2">{g.sub}</span>
              </button>
              {i < 4 && <span aria-hidden className={`absolute -right-[21px] top-[-11px] text-[15px] ${i < stage ? "text-ink" : "text-ink-3/50"}`}>→</span>}
              {/* What this stage hands on, sliding along to the one that takes it. */}
              {i === stage && i > 0 && <span key={`${id}${stage}`} aria-hidden className="wt-slide absolute -top-[4px] left-0 h-[12px] w-[12px] bg-link" style={{ "--from": "-150px" } as CSSProperties} />}
              <div key={i <= stage ? id : "hidden"} className={`mt-2 min-h-[15rem] border-t border-rule pt-3 ${i > stage ? "invisible" : "wt-rise"}`} style={{ "--w": i === stage && i > 0 ? "0.3s" : "0s" } as CSSProperties}>
                {body[i]}
              </div>
            </li>
          ))}
        </ol>
        {/* The way back: the result of step 5 is step 1 again. */}
        <svg viewBox="0 0 1160 26" className={`block w-full min-w-[980px] ${stage < 4 ? "opacity-20" : ""}`} aria-hidden>
          <path d="M1050,2 V16 H100 V6" fill="none" stroke="var(--color-link)" strokeWidth="2" />
          <path d="M95,8 L100,0 L105,8 z" fill="var(--color-link)" />
          {stage === 4 && <Traveller cycle={3} from={0.4} to={2.4} hold={0.2} d="M1050,2 V16 H100 V6" what="dot" color="var(--color-link)" />}
        </svg>
      </div>

      <div className="mt-1 flex items-center gap-1 text-[13px]">
        <button type="button" className={mainButton} onClick={(ev) => { if (ev.detail) ev.currentTarget.blur(); setStage(stage === 4 ? 0 : stage + 1); }}>
          {stage === 4 ? "Start again" : `Next: ${STAGES[stage + 1].title.toLowerCase()}`}
        </button>
        <button type="button" className={plainButton} disabled={stage === 4} onClick={() => setStage(4)}>
          Show all five
        </button>
      </div>
    </div>
  );
}
