"use client";
/**
 * The space bar. Each step of the walkthrough may offer a "beat": the next
 * thing to show inside its own picture. When it has nothing left it returns
 * false and the walkthrough moves on, so one key can present the whole thing.
 */
import { createContext, useContext, useEffect, type RefObject } from "react";

export type Beat = () => boolean;
export const BeatContext = createContext<RefObject<Beat | null> | null>(null);

export function useBeat(beat: Beat) {
  const ref = useContext(BeatContext);
  useEffect(() => {
    if (!ref) return;
    ref.current = beat;
    return () => {
      ref.current = null;
    };
  });
}

/** A row of choices, square and joined, like the phone switch on the case page. */
export function Choices<T extends string | number>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-y-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          onClick={(e) => {
            if (e.detail) e.currentTarget.blur(); // a mouse click must not capture the space bar
            onChange(o.value);
          }}
          className={`-ml-px border border-ink/30 px-2.5 py-1 first:ml-0 first:rounded-l-[3px] last:rounded-r-[3px] ${o.value === value ? "bg-ink font-medium text-white" : "text-ink-2 hover:bg-wash"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export const plainButton = "rounded-[3px] px-2.5 py-1 text-ink-2 hover:bg-wash hover:text-ink disabled:cursor-not-allowed disabled:text-ink-3/50 disabled:hover:bg-transparent";
export const mainButton = "rounded-[3px] bg-ink px-3 py-1 text-center font-medium text-white hover:bg-ink-2 disabled:cursor-not-allowed disabled:bg-rule disabled:text-ink-3";
