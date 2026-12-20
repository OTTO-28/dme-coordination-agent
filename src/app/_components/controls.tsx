"use client";
/**
 * The demo's buttons: the simulated clock, the scenario menu, the escalation
 * answers, the activity filter. They only call Server Actions; the server
 * decides what happens.
 */
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { answerEscalation, startScenario, step, type ActionResult } from "../actions";

function useAction() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<ActionResult>) =>
    start(async () => {
      const r = await fn();
      setError(r.ok ? null : r.error);
    });
  return { pending, error, run, setError };
}

/** Starting a scenario over stops a running "Play", which lives in another component. */
const STOP_PLAY = "dme:stop-play";

// ── Popover ───────────────────────────────────────────────────────────────

export function Popover({
  button,
  children,
  align = "left",
  width = "w-[26rem]",
}: {
  button: ReactNode;
  children: (close: () => void) => ReactNode;
  align?: "left" | "right";
  width?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={`flex max-w-full items-center gap-1.5 rounded-[3px] px-2 py-1 text-left hover:bg-wash ${open ? "bg-wash" : ""}`}
      >
        {button}
        <svg viewBox="0 0 12 12" className={`h-2.5 w-2.5 shrink-0 text-ink-3 ${open ? "rotate-180" : ""}`} aria-hidden>
          <path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open && (
        <div
          className={`absolute z-40 mt-2 max-h-[75vh] max-w-[calc(100vw-2rem)] overflow-y-auto rounded-md border border-ink/20 bg-white p-3 shadow-[0_8px_24px_rgba(21,23,28,0.12)] ${width} ${
            align === "right" ? "right-0" : "left-0"
          }`}
        >
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

// ── Clock ─────────────────────────────────────────────────────────────────

const plain = "rounded-[3px] px-2 py-1 text-ink-2 hover:bg-wash hover:text-ink disabled:cursor-not-allowed disabled:text-ink-3/50 disabled:hover:bg-transparent";

export function Transport({ quiet, locked, next }: { quiet: boolean; locked: boolean; next: string | null }) {
  const { pending, error, run, setError } = useAction();
  const [playing, setPlaying] = useState(false);
  const playingRef = useRef(false);

  // "Play" steps one scheduled item at a time so the page fills in as it goes.
  async function play() {
    playingRef.current = true;
    setPlaying(true);
    setError(null);
    try {
      while (playingRef.current) {
        const r = await step({ kind: "next" });
        if (!playingRef.current) break;
        if (!r.ok && r.error.includes("live call")) {
          // A real call is running: wait for it, then carry on playing.
          setError(null);
          await new Promise((res) => setTimeout(res, 4000));
          continue;
        }
        if (!r.ok) {
          setError(r.error);
          break;
        }
        if (r.quiet) break;
        await new Promise((res) => setTimeout(res, 350));
      }
    } finally {
      playingRef.current = false;
      setPlaying(false);
    }
  }
  useEffect(() => {
    const stop = () => void (playingRef.current = false);
    window.addEventListener(STOP_PLAY, stop);
    return () => {
      stop();
      window.removeEventListener(STOP_PLAY, stop);
    };
  }, []);

  const busy = pending || playing;
  const nothing = quiet && !locked;
  const main = "w-[4.5rem] rounded-[3px] bg-ink py-1 text-center font-medium text-white hover:bg-ink-2 disabled:cursor-not-allowed disabled:bg-rule disabled:text-ink-3";
  return (
    <div className="relative flex items-center gap-0.5">
      {playing ? (
        <button className={main} onClick={() => (playingRef.current = false)}>
          Pause
        </button>
      ) : (
        // Play stays available during a live call: it waits for the call, then carries on.
        <button className={main} disabled={busy || nothing} title="Run the case one step at a time until nothing is left to do" onClick={play}>
          Play
        </button>
      )}
      <button className={plain} disabled={busy || quiet || locked} title={next ? `Run the next scheduled step: ${next}` : "Run the next scheduled step"} onClick={() => run(() => step({ kind: "next" }))}>
        Step
      </button>
      <span className="mx-1 h-4 w-px bg-rule" />
      <button className={plain} disabled={busy || locked} title="Move the case clock forward one hour" onClick={() => run(() => step({ kind: "forward", minutes: 60 }))}>
        +1 h
      </button>
      <button className={plain} disabled={busy || locked} title="Move the case clock forward one day" onClick={() => run(() => step({ kind: "forward", minutes: 24 * 60 }))}>
        +1 day
      </button>
      <button className={plain} disabled={busy || quiet || locked} title="Run everything that is scheduled, without pausing between steps" onClick={() => run(() => step({ kind: "quiet" }))}>
        To end
      </button>
      {(error || (pending && !playing)) && (
        <p className={`absolute right-0 top-full z-40 mt-2 whitespace-nowrap rounded-[3px] px-2 py-1 text-xs text-white ${error ? "bg-bad" : "bg-ink"}`}>{error ?? "Working…"}</p>
      )}
    </div>
  );
}

// ── Scenarios ─────────────────────────────────────────────────────────────

export interface ScenarioGroup {
  group: string;
  items: { name: string; label: string; expect: string }[];
}

function useStartScenario(done?: () => void) {
  const { pending, error, run } = useAction();
  const [starting, setStarting] = useState<string | null>(null);
  const start = (name: string) => {
    window.dispatchEvent(new Event(STOP_PLAY));
    setStarting(name);
    run(async () => {
      const r = await startScenario(name);
      setStarting(null);
      if (r.ok) done?.();
      return r;
    });
  };
  return { pending, error, starting, start };
}

/** Every scenario as a card, grouped by the failure modes in the brief. */
export function ScenarioList({ groups, current, onStarted }: { groups: ScenarioGroup[]; current: string | null; onStarted?: () => void }) {
  const { pending, error, starting, start } = useStartScenario(onStarted);
  return (
    <div className="space-y-4">
      {groups.map((g) => (
        <div key={g.group}>
          <h3 className="pb-1 text-xs font-semibold text-ink-3">{g.group}</h3>
          <ul className="border-t border-rule">
            {g.items.map((i) => (
              <li key={i.name} className="border-b border-rule">
                <button type="button" disabled={pending} onClick={() => start(i.name)} className="group flex w-full items-baseline gap-3 px-1 py-2 text-left hover:bg-wash disabled:opacity-60">
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">
                      {i.label}
                      {i.name === current && <span className="ml-2 font-normal text-ink-3">running now</span>}
                    </span>
                    <span className="block text-xs text-ink-2">Expected: {i.expect}</span>
                  </span>
                  <span className="shrink-0 text-xs text-link group-hover:underline">{starting === i.name ? "Starting…" : i.name === current ? "Restart" : "Start"}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {error && <p className="text-xs text-bad">{error}</p>}
    </div>
  );
}

export function ScenarioMenu({ groups, current }: { groups: ScenarioGroup[]; current: string | null }) {
  const now = groups.flatMap((g) => g.items).find((i) => i.name === current);
  return (
    <Popover
      button={
        <span className="min-w-0 truncate">
          <span className="text-ink-3">Scenario </span>
          <span className="font-medium">{now?.label ?? "choose one"}</span>
        </span>
      }
    >
      {(close) => (
        <>
          <p className="pb-3 text-xs text-ink-2">Each scenario makes the simulated world misbehave in one way taken from the brief. Starting one discards the current case.</p>
          <ScenarioList groups={groups} current={current} onStarted={close} />
        </>
      )}
    </Popover>
  );
}

// ── Escalations ───────────────────────────────────────────────────────────

export function EscalationOptions({ escalationId, options }: { escalationId: string; options: string[] }) {
  const { pending, error, run } = useAction();
  return (
    <div className="flex flex-wrap items-center gap-2">
      {options.map((o) => (
        <button
          key={o}
          disabled={pending}
          onClick={() => run(() => answerEscalation(escalationId, o))}
          className={
            o === "retry"
              ? "rounded-[3px] bg-ink px-3 py-1.5 font-medium text-white hover:bg-ink-2 disabled:opacity-50"
              : "rounded-[3px] border border-ink/30 px-3 py-1.5 hover:bg-wash disabled:opacity-50"
          }
        >
          {o === "retry" ? "Try again" : o}
        </button>
      ))}
      {error && <span className="text-xs text-bad">{error}</span>}
    </div>
  );
}

// ── Activity filter ───────────────────────────────────────────────────────

export interface FilterChip {
  key: string;
  label: string;
  count: number;
  /** Classes for the square marker and for the label, in the actor's colour. */
  marker: string;
  text: string;
  meaning: string;
}

/**
 * Filters the activity feed by who produced each entry. The feed itself is
 * rendered on the server; this only sets `data-filter` on its wrapper and CSS
 * hides the rest (see globals.css).
 */
export function ActorFilter({ chips, children }: { chips: FilterChip[]; children: ReactNode }) {
  const [filter, setFilter] = useState<string | null>(null);
  const active = chips.find((c) => c.key === filter);
  return (
    <div data-filter={filter ?? undefined}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
        {chips.map((c) => {
          const on = filter === c.key;
          return (
            <button
              key={c.key}
              type="button"
              title={c.meaning}
              aria-pressed={on}
              onClick={() => setFilter(on ? null : c.key)}
              className={`flex items-center gap-1.5 py-0.5 ${on ? "font-semibold underline decoration-2 underline-offset-4" : filter ? "opacity-45 hover:opacity-100" : "hover:underline"} ${c.text}`}
            >
              <span className={`h-[7px] w-[7px] ${c.marker}`} />
              {c.label}
              <span className="font-mono font-normal text-ink-3">{c.count}</span>
            </button>
          );
        })}
        {filter && (
          <button type="button" className="text-link hover:underline" onClick={() => setFilter(null)}>
            Show all
          </button>
        )}
      </div>
      <p className="mt-1.5 min-h-9 text-xs text-ink-3">{active ? active.meaning : "Every entry is marked by who produced it. Click a marker to see only those. Amber is the only place a language model touches the case."}</p>
      {children}
    </div>
  );
}
