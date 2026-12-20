/** The case header, the human inbox, the patient's texts, the promise ledger, and the schedule. */
import { formatLocal } from "@/core/time";
import type { CaseState, Iso } from "@/core/types";
import type { CaseView } from "@/server/view";
import { describeAction } from "@/ui/describe";
import { headline, journey, stats, takenOver, type StepState } from "@/ui/summary";
import { EscalationOptions } from "./controls";
import { Empty, Mock, Note, Section, Status, type Tone } from "./ui";

function until(now: Iso, at: Iso): string {
  const min = Math.round((Date.parse(at) - Date.parse(now)) / 60000);
  if (min <= 0) return "now";
  if (min < 60) return `in ${min} min`;
  if (min < 48 * 60) return `in ${Math.round(min / 60)} h`;
  return `in ${Math.round(min / 1440)} days`;
}

// ── Case header ───────────────────────────────────────────────────────────

/** The bar over each step is its state: green done, blue in progress, red stuck, grey not started. */
const STEP: Record<StepState, { bar: string; word: string; tone: string }> = {
  done: { bar: "bg-ok", word: "Done", tone: "text-ok" },
  active: { bar: "bg-link", word: "In progress", tone: "text-link" },
  blocked: { bar: "bg-bad", word: "Stuck", tone: "text-bad" },
  todo: { bar: "bg-rule", word: "Not started", tone: "text-ink-3" },
};

const HEAD_TONE: Record<string, string> = { delivered: "text-ok", needs_human: "text-bad", handed_over: "text-ink-2", working: "text-link" };

export function Summary({ view, liveText }: { view: CaseView; liveText: string | null }) {
  const s = view.state;
  const nextRow = view.pending.find((p) => p.origin === "policy") ?? null;
  const next = nextRow ? { text: describeAction(s, nextRow.payload), dueAt: nextRow.dueAt } : null;
  const head = headline(s, next, liveText);
  const steps = journey(s);
  const n = stats(s, view.events);
  const { patient, equipment, pcp } = s.intake;
  const anchor = { patient: "patient", supplier: "suppliers", order: "order", handoff: "handoff", delivery: "handoff" } as const;

  return (
    <section>
      <div className="flex flex-wrap items-start justify-between gap-x-12 gap-y-4">
        <div>
          <h1 className="text-[26px] font-semibold leading-tight tracking-tight">
            {patient.name}, {patient.age}
          </h1>
          <p className="mt-1 text-ink-2">
            {equipment.description}, HCPCS <span className="font-mono">{equipment.hcpcs}</span>. {patient.coverage}. Ordered by {pcp.name}, {pcp.practice}.
          </p>
        </div>
        <div className="max-w-xl flex-1 basis-80">
          <p className="text-xs">
            <span className={`font-semibold ${HEAD_TONE[head.status]}`}>{head.label}</span>
            <span className="text-ink-3">
              {" "}
              · day {n.days + 1} · {formatLocal(view.now)}
            </span>
          </p>
          <p className="mt-0.5 text-[15px] font-medium leading-snug">{head.text}</p>
          {next && head.status !== "delivered" && (
            <p className="mt-1 text-xs text-ink-2">
              Next: {next.text.charAt(0).toLowerCase() + next.text.slice(1)}, {formatLocal(next.dueAt)} ({until(view.now, next.dueAt)}).
            </p>
          )}
        </div>
      </div>

      <ol className="mt-5 grid grid-cols-2 gap-x-5 gap-y-4 md:grid-cols-5">
        {steps.map((st, i) => {
          const style = STEP[st.state];
          return (
            <li key={st.key}>
              <a href={`#${anchor[st.key]}`} className="group block">
                <span className={`block h-[3px] ${style.bar}`} />
                <span className="mt-2 block text-xs">
                  <span className="font-mono text-ink-3">{i + 1}</span> <span className={style.tone}>{style.word}</span>
                </span>
                <span className={`block font-semibold group-hover:underline ${st.state === "todo" ? "text-ink-3" : ""}`}>{st.label}</span>
                <span className={`block text-xs ${st.state === "todo" ? "text-ink-3" : "text-ink-2"}`}>{st.line}</span>
              </a>
            </li>
          );
        })}
      </ol>

      <p className="mt-4 text-xs text-ink-3">
        Steps 1 to 3 run side by side. So far: {n.calls} calls, {n.faxes} faxes, {n.texts} texts to Eleanor, <span className="text-model">{n.aiReadings} readings by the model</span>,{" "}
        <span className={n.humanDecisions ? "text-human" : ""}>
          {n.humanDecisions} decision{n.humanDecisions === 1 ? "" : "s"} by a person
        </span>
        .
      </p>
    </section>
  );
}

// ── Inbox ─────────────────────────────────────────────────────────────────

export function Inbox({ s }: { s: CaseState }) {
  const open = s.escalations.filter((e) => e.status === "open");
  const handed = takenOver(s);
  if (!open.length && !handed.length) return null;
  return (
    <div className="space-y-5">
      {open.map((e) => (
        <section key={e.id} id="inbox" className="scroll-mt-20 border-l-[3px] border-bad pl-4">
          <p className="text-xs">
            <span className="font-semibold text-bad">Needs a person</span>
            <span className="text-ink-3"> · raised {formatLocal(e.raisedAt)} · work that does not depend on the answer keeps running</span>
          </p>
          <h2 className="mt-0.5 text-lg font-semibold leading-snug">{e.brief.decisionNeeded}</h2>
          <p className="mt-1 max-w-[75ch]">{e.brief.summary}</p>
          {e.brief.tried.length > 0 && (
            <>
              <h3 className="mt-3 text-xs font-semibold text-ink-3">Already tried</h3>
              <ul className="mt-1 max-h-48 max-w-[75ch] list-disc space-y-0.5 overflow-y-auto pl-4 marker:text-ink-3">
                {e.brief.tried.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </>
          )}
          <div className="mt-3">
            <EscalationOptions escalationId={e.id} options={e.brief.options} />
          </div>
          {e.brief.options.includes("retry") && e.brief.options.length > 1 && (
            <p className="mt-2 text-xs text-ink-3">Try again lets the system have another go. Any other answer means a person takes this part over and the system stops chasing it.</p>
          )}
        </section>
      ))}
      {handed.length > 0 && (
        <section className="border-l-[3px] border-ink-3 pl-4">
          <p className="text-xs font-semibold text-ink-2">Taken over by a person</p>
          <ul className="mt-1 space-y-0.5">
            {handed.map((e) => (
              <li key={e.id}>
                {e.brief.decisionNeeded} <span className="font-semibold">{e.resolution?.choice}.</span>
              </li>
            ))}
          </ul>
          <p className="mt-1 text-xs text-ink-3">The system has recorded the answer and no longer chases this.</p>
        </section>
      )}
    </div>
  );
}

// ── Texts to the patient ──────────────────────────────────────────────────

export function Phone({ s }: { s: CaseState }) {
  const sms = [...s.patient.sms].reverse();
  return (
    <Section id="phone" title="Texts sent to Eleanor" aside={<Mock>Simulated SMS</Mock>}>
      {sms.length === 0 ? (
        <Empty>None yet. She gets one at each milestone.</Empty>
      ) : (
        <ol className="max-h-[26rem] space-y-3 overflow-y-auto pr-2">
          {sms.map((m, i) => (
            <li key={`${m.kind}-${i}`}>
              <div className="font-mono text-[11px] text-ink-3">{formatLocal(m.at)}</div>
              <p className="mt-0.5 rounded-[3px] bg-wash px-3 py-2 leading-relaxed">{m.body}</p>
            </li>
          ))}
        </ol>
      )}
      <Note>Newest first. A model may reword a text. Code then checks every number, date and name survived, and if not sends the fixed wording.</Note>
    </Section>
  );
}

// ── Promises ──────────────────────────────────────────────────────────────

const COMMITMENT: Record<string, { tone: Tone; label: string }> = {
  open: { tone: "busy", label: "Waiting" },
  kept: { tone: "ok", label: "Kept" },
  broken: { tone: "bad", label: "Broken" },
  void: { tone: "idle", label: "Replaced" },
};

export function Commitments({ s, now }: { s: CaseState; now: Iso }) {
  const list = [...s.commitments].reverse();
  return (
    <Section id="promises" title="Promises made to us">
      {list.length === 0 ? (
        <Empty>None yet. When a supplier or the office gives a date, it is written here and checked on the day.</Empty>
      ) : (
        <ul>
          {list.map((c) => (
            <li key={c.id} className={`flex items-baseline justify-between gap-4 border-b border-rule py-1.5 first:pt-0 ${c.status === "void" ? "text-ink-3" : ""}`}>
              <span>
                {c.description}
                <span className="block font-mono text-[11px] text-ink-3">
                  due {formatLocal(c.dueAt)}
                  {c.status === "open" && `, ${until(now, c.dueAt)}`}
                </span>
              </span>
              <span className="text-xs">
                <Status tone={COMMITMENT[c.status].tone}>{COMMITMENT[c.status].label}</Status>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

// ── Schedule ──────────────────────────────────────────────────────────────

export function Schedule({ view }: { view: CaseView }) {
  const policy = view.pending.filter((p) => p.origin === "policy");
  const world = view.pending.filter((p) => p.origin === "world");
  return (
    <Section id="next" title="Scheduled next">
      {policy.length === 0 ? (
        <Empty>{view.state.status === "delivered" ? "Nothing. The case is complete." : "Nothing. The case is waiting on a person."}</Empty>
      ) : (
        <ul>
          {policy.slice(0, 8).map((p) => (
            <li key={p.key} className="flex items-baseline justify-between gap-4 border-b border-rule py-1.5 first:pt-0">
              <span>
                {describeAction(view.state, p.payload)}
                {p.lastError && <span className="block text-xs text-bad">The last try failed and it will be tried again: {p.lastError.slice(0, 160)}</span>}
              </span>
              <span className="shrink-0 font-mono text-[11px] text-ink-3" title={until(view.now, p.dueAt)}>
                {formatLocal(p.dueAt)}
              </span>
            </li>
          ))}
          {policy.length > 8 && <li className="pt-1.5 text-xs text-ink-3">and {policy.length - 8} more</li>}
        </ul>
      )}
      {world.length > 0 && (
        <details className="mt-3 rounded-[3px] border border-dashed border-ink-3 px-3 py-2 text-xs">
          <summary className="cursor-pointer select-none text-ink-2">What the simulated world will do next ({world.length}). The agent cannot see this.</summary>
          <ul className="mt-2 space-y-1">
            {world.map((p) => (
              <li key={p.key} className="flex justify-between gap-4 text-ink-2">
                <span>{describeAction(view.state, p.payload)}</span>
                <span className="shrink-0 font-mono text-[11px] text-ink-3">{until(view.now, p.dueAt)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </Section>
  );
}
