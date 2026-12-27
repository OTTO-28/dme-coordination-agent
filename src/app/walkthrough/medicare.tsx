"use client";
/** The Medicare rules on one page, to present and to revise from: the lists can be hidden and brought back one at a time. */
import { useState } from "react";
import { RULES } from "@/walkthrough/medicare";
import { mainButton, plainButton, useBeat } from "./beat";

const ALL = RULES.flatMap((r, i) => r.items.map((_, j) => ({ i, id: `${r.id}/${j}` })));

export function Medicare() {
  const [at, setAt] = useState(0);
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const r = RULES[at];
  const next = ALL.find((x) => hidden.has(x.id));
  const testing = hidden.size > 0;

  const show = (id: string) => setHidden((h) => new Set([...h].filter((x) => x !== id)));
  const beat = () => {
    if (next) {
      setAt(next.i);
      show(next.id);
      return true;
    }
    if (at === RULES.length - 1) return false;
    setAt(at + 1);
    return true;
  };
  useBeat(beat);

  return (
    <div>
      <ol className="grid grid-cols-1 gap-x-6 gap-y-6 sm:grid-cols-2 lg:grid-cols-5">
        {RULES.map((x, i) => (
          <li key={x.id} className={`border-t-[3px] pt-2 ${i === at ? "border-ink" : "border-rule"}`}>
            <button type="button" aria-pressed={i === at} onClick={(e) => { if (e.detail) e.currentTarget.blur(); setAt(i); }} className="block w-full text-left hover:bg-wash">
              <span className="block text-[15px] font-semibold">{x.name}</span>
              <span className="flex items-baseline gap-2">
                <span className="text-[34px] font-semibold leading-tight tracking-tight">{x.n}</span>
                <span className="text-xs text-ink-3">{x.counts}</span>
              </span>
            </button>
            <ul className="mt-1 text-[13px]">
              {x.items.map((item, j) => {
                const id = `${x.id}/${j}`;
                return (
                  <li key={id} className="min-h-[2.75rem] border-t border-rule py-1.5 leading-snug">
                    {hidden.has(id) ? (
                      <button type="button" aria-label={`Show answer ${j + 1} of ${x.name}`} onClick={(e) => { if (e.detail) e.currentTarget.blur(); setAt(i); show(id); }} className="block h-[2.1rem] w-full text-left font-mono text-xs text-ink-3 hover:bg-wash">
                        {x.n === x.items.length ? `${j + 1}` : "?"}
                      </button>
                    ) : (
                      <>
                        <span className="font-medium">{item.head}</span>
                        {item.note && <span className="block text-xs text-ink-3">{item.note}</span>}
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
          </li>
        ))}
      </ol>

      <div aria-live="polite" className="mt-5 grid min-h-[8.5rem] grid-cols-1 gap-x-8 gap-y-4 border-t border-ink pt-3 text-[13px] leading-relaxed text-ink-2 lg:grid-cols-3">
        <div>
          <h2 className="mb-1 font-semibold text-ink">{r.name}: why it matters</h2>
          <p>{r.why}</p>
          <p className="mt-1.5 text-xs text-ink-3">Source: {r.source}</p>
        </div>
        <div>
          <h2 className="mb-1 font-semibold text-ink">What the agent does</h2>
          <p>{r.agent}</p>
        </div>
        <div>
          <h2 className="mb-1 font-semibold text-ink">{r.ask.q}</h2>
          <p>{r.ask.a}</p>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2 text-[13px]">
        <button
          type="button"
          className={mainButton}
          onClick={(e) => {
            if (e.detail) e.currentTarget.blur();
            setHidden(testing ? new Set() : new Set(ALL.map((x) => x.id)));
            if (!testing) setAt(0);
          }}
        >
          {testing ? "Show the answers" : "Hide the answers"}
        </button>
        {testing && (
          <button type="button" className={plainButton} onClick={(e) => { if (e.detail) e.currentTarget.blur(); beat(); }}>
            Next answer ›
          </button>
        )}
        <span className="text-ink-3">{testing ? "Say it first, then press space or click the line." : "To test yourself."}</span>
      </div>
    </div>
  );
}
