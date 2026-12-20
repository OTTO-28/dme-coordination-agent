/**
 * The activity feed: the event log, newest first, tagged by who produced each
 * entry. This is where a reader sees where the model sits (amber) and where
 * code decides (ink). Every entry opens to its evidence: the agent's task,
 * the transcript, the faxed page, the fields the model returned.
 */
import type { ReactNode } from "react";
import { callInstructions } from "@/adapters/vapi/prompts";
import { formatDay, formatLocal } from "@/core/time";
import type { Actor, CaseState, StoredEvent } from "@/core/types";
import type { CaseView } from "@/server/view";
import { diffFacts } from "@/sim/compare";
import { consequences } from "@/ui/consequences";
import { ACTOR, criterionText, defectText, describeEvent } from "@/ui/describe";
import { ActorFilter, type FilterChip } from "./controls";
import { ACTOR_STYLE, Mock } from "./ui";

export function Timeline({ view }: { view: CaseView }) {
  const events = [...view.events].reverse();
  const days: { day: string; items: StoredEvent[] }[] = [];
  for (const e of events) {
    const day = formatDay(e.at);
    if (days.at(-1)?.day !== day) days.push({ day, items: [] });
    days.at(-1)!.items.push(e);
  }
  const concluded = consequences(view.events);
  const counts = view.events.reduce<Record<string, number>>((m, e) => ((m[e.actor] = (m[e.actor] ?? 0) + 1), m), {});
  // Rules applied to incoming facts are decisions too, even though they are not events of their own.
  counts.policy = (counts.policy ?? 0) + Object.values(concluded).reduce((n, lines) => n + lines.length, 0);

  const chips: FilterChip[] = (Object.keys(ACTOR) as Actor[]).map((a) => ({
    key: a,
    label: ACTOR[a].label,
    count: counts[a] ?? 0,
    marker: ACTOR_STYLE[a].marker,
    text: ACTOR_STYLE[a].text,
    meaning: ACTOR[a].meaning,
  }));

  return (
    <ActorFilter chips={chips}>
      <div className="max-h-[calc(100vh-13.5rem)] min-h-64 overflow-y-auto border-t border-ink/20 pr-2">
        {days.map((d) => (
          <div key={d.day} data-day>
            <h3 className="sticky top-0 z-10 border-b border-rule bg-white py-1.5 text-xs font-semibold">{d.day}</h3>
            <ol>
              {d.items.map((e) => (
                <Item key={e.seq} e={e} view={view} concluded={concluded[e.seq]} />
              ))}
            </ol>
          </div>
        ))}
      </div>
    </ActorFilter>
  );
}

function Item({ e, view, concluded }: { e: StoredEvent; view: CaseView; concluded?: string[] }) {
  const { title, detail } = describeEvent(view.state, e.event);
  const evidence = Evidence({ e, view });
  const style = ACTOR_STYLE[e.actor];
  const reader = "reader" in e.event ? e.event.reader : undefined;
  return (
    <li data-actor={e.actor} data-concluded={concluded?.length ? "" : undefined} className="grid grid-cols-[4.25rem_1fr] gap-x-2 border-b border-rule py-2">
      <span className="pt-px font-mono text-[11px] text-ink-3">{formatLocal(e.at).split(", ")[1]}</span>
      <div className="min-w-0">
        <p className={`flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] ${style.text}`}>
          <span className={`h-[7px] w-[7px] shrink-0 ${style.marker}`} />
          {ACTOR[e.actor].label}
          {reader && reader !== "scripted" && <span className="font-mono font-normal normal-case tracking-normal">{reader}</span>}
        </p>
        <p className="mt-0.5">{title}</p>
        {detail && <p className="mt-0.5 text-xs text-ink-2">{detail}</p>}
        {concluded?.map((c) => (
          <p key={c} className="mt-0.5 flex gap-1.5 text-xs">
            <span className="shrink-0 text-ink-3">↳</span>
            <span>
              <span className="font-semibold">Code decided:</span> {c}
            </span>
          </p>
        ))}
        {evidence && (
          <details className="group mt-1">
            <summary className="inline cursor-pointer select-none list-none text-xs text-link hover:underline [&::-webkit-details-marker]:hidden">
              <span className="group-open:hidden">Show</span>
              <span className="hidden group-open:inline">Hide</span> {evidence.label}
            </summary>
            <div className="mt-2">{evidence.body}</div>
          </details>
        )}
      </div>
    </li>
  );
}

function Pre({ children }: { children: ReactNode }) {
  return <pre className="max-h-80 overflow-auto whitespace-pre-wrap border-l-2 border-rule pl-3 font-sans text-xs leading-relaxed text-ink-2">{children}</pre>;
}

/** A transcript set like a record of a hearing: who spoke, then what they said. */
function Transcript({ text }: { text: string }) {
  const lines = text.split("\n").filter((l) => l.trim());
  if (!lines.some((l) => l.startsWith("Agent:"))) return <Pre>{text}</Pre>;
  return (
    <dl className="max-h-96 space-y-1.5 overflow-y-auto border-l-2 border-rule pl-3 text-xs leading-relaxed">
      {lines.map((l, i) => {
        const at = l.indexOf(":");
        const who = at > 0 ? l.slice(0, at) : "";
        const agent = who === "Agent";
        return (
          <div key={i}>
            <dt className={`inline font-semibold ${agent ? "text-ink" : "text-world"}`}>{agent ? "Our agent" : who}. </dt>
            <dd className="inline text-ink-2">{at > 0 ? l.slice(at + 1).trim() : l}</dd>
          </div>
        );
      })}
    </dl>
  );
}

/** "acceptsAssignment" -> "Accepts assignment". */
function FIELD_LABEL(k: string): string {
  const t = k
    .replace(/([a-z])([A-Z0-9])/g, "$1 $2")
    .toLowerCase()
    .replace(/\b(k\d{4}|hcpcs|npi|mbi|zip)\b/g, (m) => m.toUpperCase());
  return t.charAt(0).toUpperCase() + t.slice(1);
}

function Fields({ value }: { value: Record<string, unknown> }) {
  const show = (v: unknown): string => {
    if (v === null || v === undefined) return "not stated";
    if (typeof v === "object" && "status" in (v as object)) {
      const f = v as { status: string; evidence?: string | null };
      return f.evidence ? `${f.status}: "${f.evidence}"` : f.status;
    }
    return typeof v === "object" ? JSON.stringify(v) : String(v);
  };
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5 border-l-2 border-model pl-3 text-xs">
      {Object.entries(value).map(([k, v]) => {
        const quiet = v === "unknown" || v === null;
        return (
          <div key={k} className="contents">
            <dt className="text-ink-3">{FIELD_LABEL(k)}</dt>
            <dd className={quiet ? "text-ink-3" : ""}>{show(v)}</dd>
          </div>
        );
      })}
    </dl>
  );
}

/** The evidence behind an event, or null when there is nothing more to show. */
function Evidence({ e, view }: { e: StoredEvent; view: CaseView }): { label: string; body: ReactNode } | null {
  const ev = e.event;
  const s: CaseState = view.state;
  switch (ev.type) {
    case "call.started": {
      const c = view.calls[ev.callId];
      if (!c) return null;
      return {
        label: "what the agent was told",
        body: (
          <div className="space-y-1.5">
            <Pre>{callInstructions(c.purpose, c.brief)}</Pre>
            <p className="text-xs text-ink-3">
              Written by code from the case state.
              {c.provider === "sim" && " This call was scripted on both sides, so the task is shown for reference."}
            </p>
          </div>
        ),
      };
    }
    case "call.ended": {
      const c = view.calls[ev.callId];
      if (!c?.transcript || ev.disposition === "no_answer") return null;
      return {
        label: c.recordingUrl ? "recording and transcript" : "transcript",
        body: (
          <div className="space-y-1.5">
            {c.recordingUrl && <audio controls preload="none" src={`/api/calls/${c.id}/recording`} className="h-8 w-full" />}
            <Transcript text={c.transcript} />
            {c.checks?.map((k) => (
              <p key={k.name} className={`text-xs ${k.passed ? "text-ok" : "text-bad"}`}>
                {k.passed ? "✓" : "✗"} Automatic check on the call: {k.name.replaceAll("_", " ")}
              </p>
            ))}
            <p className="flex flex-wrap items-center gap-1.5 text-xs text-ink-3">
              {c.provider === "sim" ? (
                <Mock>Simulated: a scripted call</Mock>
              ) : c.provider === "vapi-voice" ? (
                <>
                  A real voice call. <Mock>Simulated: the other side is an AI persona</Mock>
                </>
              ) : (
                "A real voice call, answered by a person in the browser."
              )}
            </p>
          </div>
        ),
      };
    }
    case "call.facts_extracted":
      return {
        label: "the fields the model returned",
        body: (
          <div className="space-y-1.5">
            <Fields value={ev.facts as unknown as Record<string, unknown>} />
            <TruthCheck reader={ev.reader} truth={view.calls[ev.callId]?.truth} got={ev.facts} />
            <p className="text-xs text-ink-3">Checked against a fixed schema before it was recorded. &ldquo;Unknown&rdquo; is allowed and never counts as a yes.</p>
          </div>
        ),
      };
    case "fax.sent":
    case "document.received": {
      const d = view.documents[ev.documentId];
      if (!d) return null;
      const { text, pdfBase64 } = d.content as { text?: string; pdfBase64?: string };
      if (pdfBase64)
        return {
          label: "the page",
          body: (
            <div className="space-y-1.5">
              <iframe src={`/api/documents/${d.id}`} title="Faxed page" className="h-96 w-full border border-rule bg-white" />
              <p className="flex flex-wrap items-center gap-1.5 text-xs text-ink-3">
                <a href={`/api/documents/${d.id}`} target="_blank" rel="noreferrer" className="text-link hover:underline">
                  Open in a new tab
                </a>
                <Mock>Simulated: drawn by the mock office</Mock> The model reads this image, not the text behind it.
              </p>
            </div>
          ),
        };
      return { label: ev.type === "fax.sent" ? "what was faxed" : "the page", body: <Pre>{text ?? JSON.stringify(d.content, null, 2)}</Pre> };
    }
    case "document.extracted": {
      const order = s.order.signedOrder?.documentId === ev.documentId ? s.order.signedOrder : undefined;
      const note = s.order.visitNote?.documentId === ev.documentId ? s.order.visitNote : undefined;
      const problems = ev.kind === "signed_order" ? (order?.defects ?? []).map(defectText) : (note?.missing ?? []).map(criterionText);
      return {
        label: "the fields the model returned",
        body: (
          <div className="space-y-1.5">
            <Fields value={(ev.kind === "signed_order" ? ev.fields : ev.findings) as unknown as Record<string, unknown>} />
            <TruthCheck reader={ev.reader} truth={(view.documents[ev.documentId]?.content as { truth?: unknown } | undefined)?.truth} got={ev.kind === "signed_order" ? ev.fields : ev.findings} />
            {order || note ? (
              problems.length ? (
                <ul className="list-disc pl-4 text-xs text-bad">
                  {problems.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-ok">✓ Passes the checks in code.</p>
              )
            ) : (
              <p className="text-xs text-ink-3">Replaced by a later document.</p>
            )}
          </div>
        ),
      };
    }
    case "escalation.raised": {
      const b = ev.escalation.brief;
      if (!b.tried.length) return null;
      return {
        label: "what it had already tried",
        body: (
          <ul className="list-disc space-y-0.5 pl-4 text-xs text-ink-2">
            {b.tried.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        ),
      };
    }
    default:
      return null;
  }
}

/** MOCK only: did the model read the call or page the way the scripted party meant it? */
function TruthCheck({ reader, truth, got }: { reader?: string; truth: unknown; got: unknown }) {
  if (!reader || reader === "scripted" || !truth || typeof truth !== "object") return null;
  const { checked, diffs } = diffFacts(truth as Record<string, unknown>, got as Record<string, unknown>);
  if (!diffs.length)
    return (
      <p className="flex flex-wrap items-center gap-1.5 text-xs text-ok">
        ✓ All {checked} fields match what the simulated party meant. <Mock>Simulation-only check</Mock>
      </p>
    );
  return (
    <div className="text-xs text-bad">
      <p className="flex flex-wrap items-center gap-1.5 font-semibold">
        Read differently from the script on {diffs.length} of {checked} fields. <Mock>Simulation-only check</Mock>
      </p>
      <ul className="mt-1 list-disc pl-4">
        {diffs.map((d) => (
          <li key={d.field}>
            {FIELD_LABEL(d.field)}: model {JSON.stringify(d.got)}, script {JSON.stringify(d.truth)}
            {d.falseYes && <span className="ml-1 font-semibold">(a false yes)</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}
