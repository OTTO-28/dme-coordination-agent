"use client";
/** What happens when the software, not a person, goes wrong. Sequence diagrams, one message at a time. */
import { useState, type CSSProperties } from "react";
import { Choices, mainButton, plainButton, useBeat } from "./beat";
import { Arrow, BAD, Canvas, INK, INK2, INK3, LINK, OK, RULE, Text, type Tone } from "./svg";

type Msg = { from: number; to: number; text: string; tone?: Tone } | { at: number; note: string; tone: "ok" | "bad" | "grey" };
interface Story {
  id: string;
  label: string;
  ask: string;
  who: string[];
  steps: Msg[];
  answer: string;
}

export const STORIES: Story[] = [
  {
    id: "twice",
    label: "The same result arrives twice",
    ask: "Vapi's webhook and the page's own polling both report that a call has ended.",
    who: ["Webhook", "Page polling", "Engine", "Postgres"],
    steps: [
      { from: 0, to: 2, text: "call_36 has ended" },
      { from: 2, to: 3, text: "lock the case; in progress → ended; add the event" },
      { at: 3, note: "call.ended written once", tone: "ok" },
      { from: 1, to: 2, text: "call_36 has ended" },
      { from: 2, to: 3, text: "lock the case; is it still in progress?" },
      { at: 3, note: "no, so nothing is written", tone: "grey" },
    ],
    answer: "Marking the call ended and recording the event are one transaction. Whoever comes second finds nothing left to do.",
  },
  {
    id: "crash",
    label: "The server dies mid-step",
    ask: "A request is killed after it has asked Vapi to place a call, before it could write that down.",
    who: ["Request A", "Postgres", "Request B", "Vapi"],
    steps: [
      { from: 0, to: 1, text: "claim the step: pending → running" },
      { from: 0, to: 3, text: "start a call, idempotency key call_36" },
      { at: 0, note: "killed", tone: "bad" },
      { from: 2, to: 1, text: "3 minutes later: still running? put it back" },
      { from: 2, to: 1, text: "claim it again" },
      { from: 2, to: 3, text: "start a call, same key call_36" },
      { at: 3, note: "same key, same call", tone: "ok" },
    ],
    answer: "A step can run twice, so the outside effect needs a key of its own. Voice calls have one. A real fax or SMS provider would have to be given one too: today those are simulated.",
  },
  {
    id: "race",
    label: "Two things at the same moment",
    ask: "The signed order arrives in the same second that its deadline check fires.",
    who: ["Fax arrives", "Deadline check", "Engine", "Postgres"],
    steps: [
      { from: 0, to: 2, text: "the second page is in" },
      { from: 2, to: 3, text: "lock the case" },
      { from: 1, to: 2, text: "it is 5 pm: was the promise kept?" },
      { from: 2, to: 3, text: "wait for the lock", tone: "grey" },
      { at: 3, note: "promise kept, lock released", tone: "ok" },
      { from: 3, to: 2, text: "here is the case as it is now", tone: "grey" },
      { at: 2, note: "nothing overdue, nothing to do", tone: "ok" },
    ],
    answer: "One case, one lock, one event at a time. The second one always decides from the state the first one left.",
  },
  {
    id: "nonsense",
    label: "The model returns nonsense",
    ask: "The reader is down, over its limit, or answers with something that does not fit the form.",
    who: ["Engine", "Reader (Gemini)", "Postgres", "A person"],
    steps: [
      { from: 0, to: 1, text: "read this transcript", tone: "model" },
      { from: 1, to: 0, text: "an error, or a value that is not allowed", tone: "bad" },
      { from: 0, to: 2, text: "nothing recorded; step back to pending" },
      { from: 0, to: 1, text: "try again, three tries in all", tone: "model" },
      { from: 0, to: 2, text: "still failing: record that the step failed" },
      { from: 0, to: 3, text: "“Check the failing step.” Choice: try again" },
      { at: 3, note: "try again puts the same step back", tone: "ok" },
    ],
    answer: "A bad reading never reaches the case. The transcript is safe in the database, so nobody has to be called again.",
  },
  {
    id: "stall",
    label: "Our own policy has a gap",
    ask: "A bug leaves an open case with nothing scheduled. This is the worst kind: it looks fine.",
    who: ["Engine", "Postgres", "A person"],
    steps: [
      { from: 0, to: 1, text: "any work pending? any call running? anyone asked?" },
      { from: 1, to: 0, text: "no, no and no", tone: "bad" },
      { from: 0, to: 1, text: "record that the case has stalled" },
      { from: 0, to: 2, text: "“Check the failing step.”" },
    ],
    answer: "The engine asks this after every event. Tests on random worlds check that a case never stops without either a delivery or a question to a person.",
  },
];

export function Machine() {
  const [id, setId] = useState(STORIES[0].id);
  const [shown, setShown] = useState(1);
  const story = STORIES.find((s) => s.id === id)!;
  const total = story.steps.length;

  useBeat(() => {
    if (shown >= total) return false;
    setShown(shown + 1);
    return true;
  });

  const gap = 1160 / story.who.length;
  const x = (i: number) => gap * (i + 0.5);
  const y = (i: number) => 78 + i * 42;
  const H = 58 + 7 * 42;

  return (
    <div>
      <div className="mb-3 text-[13px]">
        <Choices label="What fails" value={id} onChange={(v) => { setId(v); setShown(1); }} options={STORIES.map((s) => ({ value: s.id, label: s.label }))} />
      </div>
      <p className="mb-3 text-[14px] text-ink-2">{story.ask}</p>
      <Canvas w={1160} h={H} label={`${story.label}. ${story.answer}`}>
        {story.who.map((w, i) => (
          <g key={w}>
            <line x1={x(i)} x2={x(i)} y1={36} y2={H} stroke={RULE} strokeWidth={1.5} />
            <rect x={x(i) - 82} y={4} width={164} height={32} rx={3} fill={w === "Engine" ? INK : "#fff"} stroke={w.startsWith("Reader") ? "var(--color-model)" : INK} strokeWidth={1.5} />
            <Text x={x(i)} y={25} lines={w} size={13.5} weight={600} anchor="middle" fill={w === "Engine" ? "#fff" : w.startsWith("Reader") ? "var(--color-model)" : INK} />
          </g>
        ))}
        {story.steps.slice(0, shown).map((m, i) => {
          const last = i === shown - 1;
          if ("note" in m) {
            const c = m.tone === "ok" ? OK : m.tone === "bad" ? BAD : INK3;
            const w = m.note.length * 7 + 26;
            return (
              <g key={i} className={last ? "wt-show" : undefined}>
                <rect x={x(m.at) - w / 2} y={y(i) - 14} width={w} height={26} rx={2} fill="#fff" stroke={c} strokeWidth={1.5} />
                <Text x={x(m.at)} y={y(i) + 4} lines={m.note} size={13} weight={600} fill={c} anchor="middle" />
              </g>
            );
          }
          const dir = m.to > m.from ? 1 : -1;
          return (
            <g key={i}>
              {last && <circle key={`${id}${i}`} r={6} fill={m.tone === "bad" ? BAD : m.tone === "model" ? "var(--color-model)" : LINK} className="wt-fly wt-leave" style={{ "--x0": `${x(m.from)}px`, "--y0": `${y(i)}px`, "--x1": `${x(m.to)}px`, "--y1": `${y(i)}px`, "--d": "0.7s" } as CSSProperties} />}
              <Arrow d={`M${x(m.from) + dir * 4},${y(i)} H${x(m.to) - dir * 4}`} tone={last && !m.tone ? "link" : (m.tone ?? "ink")} />
              <rect x={(x(m.from) + x(m.to)) / 2 - m.text.length * 3.3 - 4} y={y(i) - 21} width={m.text.length * 6.6 + 8} height={16} fill="#fff" />
              <Text x={(x(m.from) + x(m.to)) / 2} y={y(i) - 8} lines={m.text} size={12.5} fill={INK2} anchor="middle" />
            </g>
          );
        })}
      </Canvas>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 text-[13px]">
        <button type="button" className={mainButton} onClick={(e) => { if (e.detail) e.currentTarget.blur(); setShown(shown >= total ? 1 : shown + 1); }}>
          {shown >= total ? "Start again" : "Next message"}
        </button>
        <button type="button" className={plainButton} disabled={shown >= total} onClick={() => setShown(total)}>
          Show all
        </button>
        <p className={`text-[14px] font-medium ${shown >= total ? "" : "invisible"}`}>{story.answer}</p>
      </div>
    </div>
  );
}
