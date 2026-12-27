"use client";
/** Moves between the steps. Arrow keys change step; space shows the next thing, then moves on. */
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { BeatContext, mainButton, plainButton, type Beat } from "./beat";
import { CHAPTERS } from "./chapters";

export function Walkthrough({ step }: { step: string }) {
  const [at, setAt] = useState(() => Math.max(0, CHAPTERS.findIndex((c) => c.id === step)));
  const beat = useRef<Beat | null>(null);
  const c = CHAPTERS[at];
  const last = CHAPTERS.length - 1;

  const go = (i: number) => {
    const n = Math.max(0, Math.min(last, i));
    if (n === at) return;
    setAt(n);
    window.history.replaceState(null, "", `?step=${CHAPTERS[n].id}`);
    window.scrollTo({ top: 0, behavior: "instant" });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.metaKey || e.ctrlKey || e.altKey || el.closest("input, textarea, select")) return;
      if (e.key === "ArrowRight" || e.key === "PageDown") go(at + 1);
      else if (e.key === "ArrowLeft" || e.key === "PageUp") go(at - 1);
      else if (e.key === " ") {
        // A button reached with the keyboard keeps its own space bar.
        if (el.closest("button, a, summary, [tabindex]")) return;
        if (!beat.current?.()) go(at + 1);
      } else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <BeatContext value={beat}>
      <nav aria-label="Steps" className="sticky top-[53px] z-20 border-b border-rule bg-white">
        <ol className="mx-auto flex max-w-[1240px] gap-x-3 overflow-x-auto px-6">
          {CHAPTERS.map((x, i) => (
            <li key={x.id} className="shrink-0">
              <button
                type="button"
                aria-current={i === at ? "step" : undefined}
                onClick={(e) => { if (e.detail) e.currentTarget.blur(); go(i); }}
                className={`border-b-[3px] py-2 text-[12.5px] ${i === at ? "border-ink font-semibold" : "border-transparent text-ink-2 hover:text-ink"}`}
              >
                <span className="mr-1 font-mono text-[11px] font-normal text-ink-3">{i + 1}</span>
                {x.tab}
              </button>
            </li>
          ))}
        </ol>
      </nav>

      <main className="mx-auto max-w-[1240px] px-6 pb-24 pt-6">
        <h1 className="text-[28px] font-semibold leading-tight tracking-tight">{c.title}</h1>
        <p className="mb-5 mt-2 max-w-[130ch] text-[15px] leading-relaxed text-ink-2">{c.say}</p>
        <div key={c.id}>{c.visual}</div>
        <div className="mt-6 flex flex-wrap items-baseline justify-between gap-x-8 gap-y-1 border-t border-rule pt-3">
          <p className="max-w-[96ch] text-[15px] font-medium">{c.point}</p>
          <p className="font-mono text-[11.5px] text-ink-3">{c.code}</p>
        </div>
      </main>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-rule bg-white">
        <div className="mx-auto flex max-w-[1240px] items-center gap-2 px-6 py-2 text-[13px]">
          <button type="button" className={plainButton} disabled={at === 0} onClick={(e) => { if (e.detail) e.currentTarget.blur(); go(at - 1); }}>
            ← Back
          </button>
          <span className="font-mono text-xs text-ink-3">
            {at + 1} / {CHAPTERS.length}
          </span>
          <span className="ml-auto hidden text-xs text-ink-3 sm:inline">Arrow keys change step. Space shows the next thing.</span>
          {at < last ? (
            <button type="button" className={mainButton} onClick={(e) => { if (e.detail) e.currentTarget.blur(); go(at + 1); }}>
              {CHAPTERS[at + 1].tab} →
            </button>
          ) : (
            <Link href="/" className={mainButton}>
              Now run it live →
            </Link>
          )}
        </div>
      </div>
    </BeatContext>
  );
}
