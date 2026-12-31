"use client";
/**
 * A recorded case, played back. "Movement" shows the parties and what travels
 * between them; "Timeline" shows the whole case as a chart, one column per
 * event and one lane per party. Everything on both is computed here, in the
 * browser, by the same reducer and policy the server runs.
 */
import { useEffect, useMemo, useState } from "react";
import { formatDay, formatLocal, isoDate } from "@/core/time";
import type { CaseEvent, StoredEvent } from "@/core/types";
import { consequences } from "@/ui/consequences";
import { ACTOR, describeAction, describeEvent, partyName } from "@/ui/describe";
import { journey } from "@/ui/summary";
import { chart, frames, wanted, type Lane, type Outcome } from "@/walkthrough/model";
import type { RunName } from "@/walkthrough/names";
import recorded from "@/walkthrough/runs.json";
import { ACTOR_STYLE } from "../_components/ui";
import { Choices, mainButton, plainButton, useBeat } from "./beat";
import { Flow } from "./flow";
import { BAD, HUMAN, INK, INK2, INK3, LINK, MODEL, OK, RULE } from "./svg";

const RUNS = recorded as unknown as Record<RunName, StoredEvent[]>;

const LANES: { lane: Lane; label: string }[] = [
  { lane: "patient", label: "Eleanor" },
  { lane: "supplier", label: "Suppliers" },
  { lane: "pcp", label: "Doctor's office" },
  { lane: "person", label: "A person" },
];
const W = 1160;
const LEFT = 112;
const ROW = 22;
const PROMISE = 20;
const TOP = 26;

const tone: Record<Outcome, { stroke: string; fill: string }> = {
  good: { stroke: OK, fill: "#e4f1e9" },
  bad: { stroke: BAD, fill: "#fbe9e7" },
  none: { stroke: INK3, fill: "#f0f1f3" },
};

/** As many whole words of a name as fit. */
function fit(name: string, room: number): string {
  let out = "";
  for (const w of name.split(" ")) {
    if (`${out} ${w}`.trim().length > room) break;
    out = `${out} ${w}`.trim();
  }
  return out;
}

/** How long each event stays on screen while playing, in milliseconds: long enough to follow what moves. */
const DWELL: Partial<Record<CaseEvent["type"], number>> = {
  "case.opened": 700,
  "call.started": 600,
  "call.ended": 850,
  "call.facts_extracted": 1700,
  "fax.sent": 1500,
  "document.received": 1100,
  "document.extracted": 1700,
  "sms.sent": 1200,
  "commitment.broken": 2200,
  "supplier.failed": 2000,
  "escalation.raised": 2600,
};
const dwellOf = (e: CaseEvent) => DWELL[e.type] ?? 1000;
/** Extra time when the calendar has moved on. */
const NEW_DAY = 900;
const VIEWS = [
  { value: "movement", label: "Movement" },
  { value: "timeline", label: "Timeline" },
] as const;
type View = (typeof VIEWS)[number]["value"];
const SPEEDS = [
  { value: 1, label: "1×" },
  { value: 2, label: "2×" },
];

export interface RunChoice {
  name: RunName;
  label: string;
  /** What to look for, in a sentence. */
  watch: string;
  /** Column to open on; the shared first morning is skipped where it is not the point. */
  start?: number;
}

export function RunPlayer({ choices }: { choices: RunChoice[] }) {
  const [name, setName] = useState(choices[0].name);
  const [view, setView] = useState<View>("movement");
  const [speed, setSpeed] = useState(1);
  const choice = choices.find((c) => c.name === name)!;
  return (
    <div>
      {choices.length > 1 && (
        <div className="mb-3 text-[13px]">
          <Choices label="What goes wrong" value={name} onChange={setName} options={choices.map((c) => ({ value: c.name, label: c.label }))} />
        </div>
      )}
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        <p className="text-[14px] text-ink-2">{choice.watch}</p>
        <div className="text-xs">
          <Choices label="How to show it" value={view} onChange={setView} options={[...VIEWS]} />
        </div>
      </div>
      <Player key={name} name={name} start={choice.start ?? 0} view={view} speed={speed} setSpeed={setSpeed} above={choices.length > 1 ? 372 : 325} />
    </div>
  );
}

function Player({ name, start, view, above, speed, setSpeed }: { name: RunName; start: number; view: View; above: number; speed: number; setSpeed: (n: number) => void }) {
  const events = RUNS[name];
  const fr = useMemo(() => frames(events), [events]);
  const ch = useMemo(() => chart(fr), [fr]);
  const decided = useMemo(() => consequences(events), [events]);
  const [at, setAt] = useState(start);
  const [playing, setPlaying] = useState(false);
  const last = ch.cols - 1;
  const running = playing && at < last;
  // Days between this event and the one before it: most of a case is waiting.
  const gap = at ? Math.round((Date.parse(isoDate(events[at].at)) - Date.parse(isoDate(events[at - 1].at))) / 86_400_000) : 0;
  const dwell = dwellOf(events[at].event) / speed;

  useEffect(() => {
    if (!running) return;
    const t = setTimeout(() => setAt((i) => Math.min(last, i + 1)), dwell + (gap ? NEW_DAY / speed : 0));
    return () => clearTimeout(t);
  }, [running, at, last, dwell, gap, speed]);

  useBeat(() => {
    if (at >= last) return false;
    setPlaying(!playing);
    return true;
  });

  const go = (i: number) => {
    setPlaying(false);
    setAt(Math.max(0, Math.min(last, i)));
  };

  // ── geometry ──
  const lanes = LANES.filter((l) => l.lane !== "person" || ch.marks.some((m) => m.lane === "person"));
  const step = (W - LEFT - 14) / ch.cols;
  const x = (col: number) => LEFT + step * (col + 0.5);
  const tops = {} as Record<Lane, number>;
  let y = TOP;
  for (const { lane } of lanes) {
    tops[lane] = y;
    y += ch.rows[lane] * ROW + (ch.promises.some((p) => p.lane === lane) ? PROMISE : 0) + 14;
  }
  const H = y + 4;
  const mid = (lane: Lane, row = 0) => tops[lane] + 7 + row * ROW + ROW / 2;
  const promiseY = (lane: Lane) => tops[lane] + 7 + ch.rows[lane] * ROW + PROMISE / 2;
  const seen = (col: number) => (col <= at ? 1 : 0.16);

  const { e, s } = fr[at];
  const text = describeEvent(s, e.event);
  const transcript = e.event.type === "call.ended" && e.event.disposition === "answered" ? e.event.transcript.split("\n") : null;
  const brief = e.event.type === "escalation.raised" ? e.event.escalation.brief : null;
  const next = wanted(s).filter((w) => !(w.action.kind === "send_sms" && s.patient.sms.some((m) => m.kind === (w.action as { sms: string }).sms)));
  const style = ACTOR_STYLE[e.actor];

  const play = (
    <button type="button" className={`${mainButton} w-[5rem]`} onClick={(ev) => { if (ev.detail) ev.currentTarget.blur(); if (at >= last) setAt(0); setPlaying(!running); }}>
      {running ? "Pause" : at >= last ? "Replay" : "Play"}
    </button>
  );

  return (
    <div>
      {view === "movement" && (
        <div className="mb-1 flex items-baseline gap-3 border-t border-rule pt-2 text-[13px]">
          {play}
          <p className="ml-1 w-[160px] shrink-0 font-mono text-[12.5px] font-semibold">{formatLocal(e.at)}</p>
          {gap > 0 && (
            <p key={at} className="wt-rise shrink-0 text-[13px] font-semibold text-link">
              {gap === 1 ? "The next day" : `${gap} days later`}
            </p>
          )}
          <p className="min-w-0 truncate text-[15px] font-semibold">{text.title}</p>
        </div>
      )}
      {view === "movement" && <Flow fr={fr} at={at} dwell={dwell} above={above} />}
      {view === "timeline" && <>
      <ol className="mb-3 grid grid-cols-5 gap-x-3 text-xs">
        {journey(s).map((j) => (
          <li key={j.key} className={`border-t-[3px] pt-1 ${j.state === "done" ? "border-ok" : j.state === "active" ? "border-link" : j.state === "blocked" ? "border-bad" : "border-rule"}`}>
            <span className={j.state === "todo" ? "text-ink-3" : "font-semibold"}>{j.label}</span>
          </li>
        ))}
      </ol>

      <div className="overflow-x-auto">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          style={{ minWidth: 860 }}
          className="block w-full cursor-pointer select-none"
          role="img"
          aria-label="Chart of the case: one column per event, one lane per party"
          onClick={(ev) => {
            const r = ev.currentTarget.getBoundingClientRect();
            go(Math.floor((((ev.clientX - r.left) / r.width) * W - LEFT) / step));
          }}
        >
          {ch.days.map((d, i) => (
            <g key={d.label}>
              {i % 2 === 1 && <rect x={x(d.from) - step / 2} y={0} width={step * (d.to - d.from + 1)} height={H} fill="#f8f8f6" />}
              {/* A day with one or two events is too narrow for its label, so the label sits to its left. */}
              <text x={d.to - d.from >= 2 ? x(d.from) - step / 2 + 4 : x(d.to) + step / 2 - 3} textAnchor={d.to - d.from >= 2 ? "start" : "end"} y={14} fontSize={11.5} fill={INK2} fontWeight={600}>
                {d.label}
              </text>
            </g>
          ))}
          {lanes.map(({ lane, label }) => (
            <g key={lane}>
              <line x1={0} x2={W} y1={tops[lane]} y2={tops[lane]} stroke={RULE} />
              <text x={0} y={mid(lane) + 4} fontSize={13} fontWeight={600} fill={lane === "person" ? HUMAN : INK}>
                {label}
              </text>
              {ch.promises.some((p) => p.lane === lane) && (
                <text x={0} y={promiseY(lane) + 4} fontSize={11.5} fill={INK3}>
                  promises
                </text>
              )}
            </g>
          ))}

          {ch.bars.map((b) => {
            const t = b.read !== undefined && at >= b.read ? tone[b.outcome] : tone.none;
            const w = x(b.to) - x(b.from) + step * 0.7;
            const bx = x(b.from) - step * 0.35;
            const room = Math.floor((w - 8) / 5.6);
            return (
              <g key={`${b.lane}${b.from}`} opacity={seen(b.from)}>
                <title>{b.name}</title>
                <rect x={bx} y={mid(b.lane, b.row) - 8} width={w} height={16} rx={2} fill={t.fill} stroke={t.stroke} strokeDasharray={b.read === undefined ? "3 2" : undefined} />
                {b.lane === "supplier" && room > 4 && (
                  <text x={bx + 5} y={mid(b.lane, b.row) + 3.5} fontSize={10} fill={INK2}>
                    {fit(b.name, room)}
                  </text>
                )}
                {b.read !== undefined && <rect x={x(b.read) - 4} y={mid(b.lane, b.row) - 4} width={8} height={8} fill={MODEL} opacity={seen(b.read)} />}
              </g>
            );
          })}

          {ch.marks.map((m) => {
            const cx = x(m.col);
            const cy = mid(m.lane, m.row);
            const c = tone[m.outcome].stroke;
            return (
              <g key={`${m.lane}${m.col}`} opacity={seen(m.col)}>
                {(m.kind === "fax_out" || m.kind === "paper_in") && (
                  <g>
                    <rect x={cx - 5.5} y={cy - 7.5} width={11} height={15} fill="#fff" stroke={INK} strokeWidth={1.2} />
                    <path d={m.kind === "fax_out" ? `M${cx},${cy + 4} V${cy - 4} M${cx - 3},${cy - 1} L${cx},${cy - 4} L${cx + 3},${cy - 1}` : `M${cx},${cy - 4} V${cy + 4} M${cx - 3},${cy + 1} L${cx},${cy + 4} L${cx + 3},${cy + 1}`} fill="none" stroke={INK} strokeWidth={1.2} />
                  </g>
                )}
                {m.kind === "read" && <rect x={cx - 5} y={cy - 5} width={10} height={10} fill={MODEL} stroke={c} strokeWidth={2} />}
                {m.kind === "text" && <path d={`M${cx - 6},${cy - 6} h12 v9 h-7 l-3,4 v-4 h-2 z`} fill="#fff" stroke={INK} strokeWidth={1.2} />}
                {(m.kind === "missed" || m.kind === "dropped") && <path d={`M${cx - 5},${cy - 5} L${cx + 5},${cy + 5} M${cx + 5},${cy - 5} L${cx - 5},${cy + 5}`} stroke={BAD} strokeWidth={2.4} />}
                {m.kind === "person" && <circle cx={cx} cy={cy} r={6} fill={HUMAN} />}
              </g>
            );
          })}

          {ch.promises
            .filter((p) => p.from <= at)
            .map((p) => {
              const settled = p.to !== null && p.to <= at;
              const c = !settled ? LINK : p.status === "broken" ? BAD : p.status === "kept" ? OK : INK3;
              const py = promiseY(p.lane);
              const end = x(settled ? p.to! : at);
              return (
                <g key={p.id}>
                  <title>{p.text}</title>
                  <circle cx={x(p.from)} cy={py} r={3} fill={c} />
                  <line x1={x(p.from)} x2={end} y1={py} y2={py} stroke={c} strokeWidth={2.5} />
                  {settled && (
                    <text x={end + 5} y={py + 4} fontSize={11.5} fontWeight={600} fill={c}>
                      {p.status === "broken" ? "missed" : p.status}
                    </text>
                  )}
                </g>
              );
            })}

          <line x1={x(at)} x2={x(at)} y1={18} y2={H} stroke={LINK} strokeWidth={1.5} />
          <path d={`M${x(at) - 5},17 h10 l-5,7 z`} fill={LINK} />
        </svg>
      </div>
      </>}
      {view === "movement" && <Scrub days={ch.days} cols={ch.cols} at={at} go={go} />}

      <div className="mt-2 flex flex-wrap items-center gap-x-1 gap-y-2 border-b border-rule pb-3 text-[13px]">
        {view === "timeline" && play}
        <button type="button" aria-label="Previous event" className={plainButton} disabled={at === 0} onClick={() => go(at - 1)}>
          ‹ Back
        </button>
        <button type="button" aria-label="Next event" className={plainButton} disabled={at === last} onClick={() => go(at + 1)}>
          Forward ›
        </button>
        <button type="button" className={plainButton} disabled={at === last} onClick={() => go(last)}>
          To end
        </button>
        <span className="font-mono text-xs text-ink-3">
          event {at + 1} of {ch.cols}
        </span>
        <span className="ml-3 text-xs">
          <Choices label="Speed" value={speed} onChange={setSpeed} options={SPEEDS} />
        </span>
        {view === "timeline" ? <Legend /> : <p className="ml-auto text-xs text-ink-3"><span className="text-model">Amber</span>: the model read it. <span className="text-link">Blue</span>: on the phone, or a promise still open.</p>}
      </div>

      <div className="grid grid-cols-1 gap-x-10 gap-y-4 pt-3 md:grid-cols-[1.35fr_1fr_1fr]">
        <div className="min-h-[9.5rem]">
          <p className="flex items-center gap-2 text-xs text-ink-3">
            <span className="font-mono">{formatLocal(e.at)}</span>
            <span className={`h-2 w-2 ${style.marker}`} />
            <span className={style.text}>{ACTOR[e.actor].label}</span>
          </p>
          {view === "timeline" && <p className="mt-1 text-[15px] font-semibold leading-snug">{text.title}</p>}
          {(decided[e.seq] ?? []).map((l) => (
            <p key={l} className="mt-1 text-[13px]">
              <span className="font-semibold">Code decided:</span> {l}
            </p>
          ))}
          {text.detail && <p className="mt-1 text-[13px] text-ink-2">{text.detail}</p>}
          {brief && (
            <div className="mt-2 border-l-[3px] border-human pl-3 text-[13px]">
              <p className="text-xs font-semibold text-ink-3">Already tried</p>
              <ul className="text-ink-2">
                {brief.tried.slice(0, 4).map((t) => (
                  <li key={t}>{t}</li>
                ))}
                {brief.tried.length > 4 && <li>and {brief.tried.length - 4} more, each with its reason</li>}
              </ul>
              <p className="mt-1 text-xs font-semibold text-ink-3">The person can choose</p>
              <p className="text-ink-2">{brief.options.map((o) => (o === "retry" ? "Try again" : o)).join(" / ")}</p>
            </div>
          )}
          {transcript && (
            <div className="mt-2 max-h-28 overflow-y-auto border-l-[3px] border-rule pl-3 text-xs text-ink-2" tabIndex={0} aria-label="Transcript">
              {transcript.map((l, i) => {
                const cut = l.indexOf(": ");
                return (
                  <p key={i}>
                    <span className="font-semibold">{l.startsWith("Agent") ? "Agent" : l.slice(0, cut).split(" ")[0]}</span> {l.slice(cut + 2)}
                  </p>
                );
              })}
            </div>
          )}
        </div>
        <div>
          <p className="text-xs font-semibold text-ink-3">Promises code is watching</p>
          <ul className="mt-1 space-y-1.5 text-[13px]">
            {s.commitments.length === 0 && <li className="text-ink-3">None yet.</li>}
            {s.commitments.map((c) => (
              <li key={c.id}>
                <span className={c.status === "open" ? "text-link" : c.status === "kept" ? "text-ok" : c.status === "broken" ? "text-bad" : "text-ink-3"}>
                  {c.status === "open" ? "Open" : c.status === "kept" ? "Kept" : c.status === "broken" ? "Missed" : "Replaced"}
                </span>{" "}
                {partyName(s, c.by)}: {c.kind === "deliver_equipment" ? "deliver the chair" : "return the signed order"}
                <span className="text-ink-3">, {c.kind === "deliver_equipment" ? `ask Eleanor on ${formatDay(c.dueAt)}` : `by ${formatDay(c.dueAt)}`}</span>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <p className="text-xs font-semibold text-ink-3">Work code wants next</p>
          <ul className="mt-1 space-y-1.5 text-[13px]">
            {next.length === 0 && <li className="text-ink-3">{s.status === "delivered" ? "Nothing. The case is closed." : Object.values(s.calls).some((c) => !c.disposition) ? "Nothing new. Calls are in progress." : "Nothing until something comes back."}</li>}
            {next.slice(0, 5).map((w) => (
              <li key={w.key}>
                {describeAction(s, w.action)}
                <span className="text-ink-3">, {w.dueAt <= s.asOf ? "now" : formatLocal(w.dueAt)}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

/** The days of the case, as a bar to click on. Each event has the same width, so quiet days are short. */
function Scrub({ days, cols, at, go }: { days: { from: number; to: number; label: string }[]; cols: number; at: number; go: (i: number) => void }) {
  return (
    <div
      className="relative mt-1 flex h-[26px] cursor-pointer select-none"
      onClick={(ev) => {
        const r = ev.currentTarget.getBoundingClientRect();
        go(Math.floor(((ev.clientX - r.left) / r.width) * cols));
      }}
    >
      {days.map((d) => (
        <div key={d.label} title={d.label} style={{ width: `${((d.to - d.from + 1) / cols) * 100}%` }} className="border-l border-ink/40 pl-1.5 text-[11px] text-ink-3">
          <span className="block overflow-hidden whitespace-nowrap">{d.label}</span>
        </div>
      ))}
      <div className="absolute inset-x-0 bottom-0 h-[4px] bg-rule">
        <div className="h-full bg-link transition-[width] duration-300" style={{ width: `${((at + 1) / cols) * 100}%` }} />
      </div>
    </div>
  );
}

function Legend() {
  const k = "flex items-center gap-1.5";
  return (
    <ul className="ml-auto flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-2">
      <li className={k}><span className="h-2.5 w-5 rounded-[2px] border border-ink-3 bg-[#f0f1f3]" /> call</li>
      <li className={k}><span className="h-2.5 w-5 rounded-[2px] border border-dashed border-ink-3" /> no answer</li>
      <li className={k}><span className="h-2 w-2 bg-model" /> the model reads it</li>
      <li className={k}><span className="h-3 w-2.5 border border-ink" /> page out or in</li>
      <li className={k}><span className="h-2.5 w-2.5 border border-ink [border-bottom-left-radius:4px]" /> text</li>
      <li className={k}><span className="font-semibold text-bad">✕</span> missed or dropped</li>
      <li className={k}><span className="h-[2.5px] w-5 bg-link" /> open promise</li>
    </ul>
  );
}
