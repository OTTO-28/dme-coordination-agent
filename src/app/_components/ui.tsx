/** Small presentational pieces shared by every page. No data access. */
import type { ReactNode } from "react";
import type { Actor } from "@/core/types";

/** A part of the page: a rule, a heading, content. No box around it. */
export function Section({ id, title, aside, children, className = "" }: { id?: string; title: ReactNode; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section id={id} className={`scroll-mt-20 border-t border-rule pt-4 ${className}`}>
      <header className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="text-[15px] font-semibold">{title}</h2>
        {aside && <div className="text-xs text-ink-3">{aside}</div>}
      </header>
      {children}
    </section>
  );
}

export type Tone = "ok" | "bad" | "busy" | "idle";

const MARKER: Record<Tone, string> = {
  ok: "bg-ok",
  bad: "bg-bad",
  busy: "bg-link",
  idle: "border border-ink-3",
};

/** A state, as a small square and a word. Colour carries the state; the word says it. */
export function Status({ tone = "idle", children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <span className={`h-[7px] w-[7px] shrink-0 ${MARKER[tone]}`} />
      {children}
    </span>
  );
}

/** A short label on a row: "Primary", "Backup". */
export function Tag({ children, strong = false }: { children: ReactNode; strong?: boolean }) {
  return (
    <span className={`rounded-[3px] px-1 py-px text-[11px] font-medium leading-tight ${strong ? "bg-ink text-white" : "border border-ink-3 text-ink-2"}`}>{children}</span>
  );
}

/**
 * Who produced an activity entry. Code is ink (solid when it decided, hollow
 * when it carried a step out), so the one saturated colour in the feed is
 * amber: the language model.
 */
export const ACTOR_STYLE: Record<Actor, { marker: string; text: string }> = {
  policy: { marker: "bg-ink", text: "text-ink" },
  system: { marker: "border border-ink-3 bg-white", text: "text-ink-2" },
  llm: { marker: "bg-model", text: "text-model" },
  world: { marker: "bg-world", text: "text-world" },
  human: { marker: "bg-human", text: "text-human" },
};

/** A yes / no / not-known mark. "Not known" is deliberately quiet: it is not a yes. */
export function Mark({ value, title }: { value: string | null | undefined; title?: string }) {
  if (value === "yes")
    return (
      <span title={title ?? "yes"} className="font-semibold text-ok">
        ✓
      </span>
    );
  if (value === "no")
    return (
      <span title={title ?? "no"} className="font-semibold text-bad">
        ✗
      </span>
    );
  return (
    <span title={title ?? "not known"} className="text-ink-3/50">
      –
    </span>
  );
}

/** Stages in a line: done ones ticked, the current one in bold. */
export function Steps<T extends string>({ steps, current, off = [] }: { steps: { stage: T; label: string }[]; current: T; off?: T[] }) {
  const shown = steps.filter((s) => s.stage === current || !off.includes(s.stage));
  const at = shown.findIndex((s) => s.stage === current);
  const finished = at === shown.length - 1;
  return (
    <ol className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
      {shown.map((s, i) => {
        const done = i < at || (finished && i === at);
        return (
          <li key={s.stage} className="flex items-center gap-2">
            {i > 0 && <span className="text-ink-3/60">→</span>}
            <span className={done ? "text-ink-2" : i === at ? "font-semibold text-ink underline decoration-link decoration-2 underline-offset-4" : "text-ink-3/70"}>
              {done && <span className="mr-1 text-ok">✓</span>}
              {s.label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export function Kv({ k, children }: { k: string; children: ReactNode }) {
  return (
    <div className="flex gap-3">
      <dt className="w-28 shrink-0 text-ink-3">{k}</dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="text-ink-3">{children}</p>;
}

/** Marks something as part of the simulated world, not the system. Dashed always means simulated. */
export function Mock({ children = "Simulated" }: { children?: ReactNode }) {
  return (
    <span title="Part of the simulated world, not of the system" className="rounded-[3px] border border-dashed border-ink-3 px-1 py-px text-[11px] leading-tight text-ink-3">
      {children}
    </span>
  );
}

/** Small print under a section. Use sparingly. */
export function Note({ children }: { children: ReactNode }) {
  return <p className="mt-2 text-xs text-ink-3">{children}</p>;
}
