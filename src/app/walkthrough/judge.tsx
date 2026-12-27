"use client";
/** From words to a decision: the reader's fields on one side, the real rules on the other, with every field editable. */
import { useState } from "react";
import { NOTE_CRITERIA, type NoteFindings, type OrderFields, type SupplierCallFacts } from "@/core/facts";
import { checkNote, DEFECT_TEXT, validateOrder } from "@/core/rules/order";
import { judgeSupplier } from "@/core/rules/suppliers";
import type { CaseEvent, StoredEvent, Tri } from "@/core/types";
import { ELEANOR } from "@/sim/fixtures";
import { CRITERION_SHORT, ORDER_CHECKS } from "@/ui/describe";
import recorded from "@/walkthrough/runs.json";
import { HARD_CASES } from "../../../scripts/hard-cases";
import { Choices } from "./beat";

const BASE = (recorded as unknown as Record<"baseline", StoredEvent[]>).baseline.map((e) => e.event);

type Facts = Pick<SupplierCallFacts, "acceptingNewMedicare" | "stocksK0001" | "servesPatientZip" | "acceptsAssignment" | "offeredHcpcs" | "deliveryBusinessDays">;
interface Example {
  id: string;
  label: string;
  lines: string[];
  facts: Facts;
}

function fromRun(id: string, label: string): Example {
  const call = BASE.find((e): e is Extract<CaseEvent, { type: "call.started" }> => e.type === "call.started" && e.party.kind === "supplier" && e.party.id === id)!;
  const ended = BASE.find((e): e is Extract<CaseEvent, { type: "call.ended" }> => e.type === "call.ended" && e.callId === call.callId)!;
  const read = BASE.find((e): e is Extract<CaseEvent, { type: "call.facts_extracted" }> => e.type === "call.facts_extracted" && e.callId === call.callId)!;
  return { id, label, lines: ended.transcript.split("\n"), facts: read.facts as SupplierCallFacts };
}

const hard = HARD_CASES.find((c) => c.id === "accepts-medicare-is-not-assignment")!;
const EXAMPLES: Example[] = [
  fromRun("s04", "Four clear yeses"),
  { id: "hard", label: "“We take Medicare”", lines: hard.transcript.split("\n"), facts: { offeredHcpcs: null, ...(hard.truth as Omit<Facts, "offeredHcpcs">) } },
  fromRun("s07", "Offers another chair"),
  fromRun("s10", "No to assignment"),
  fromRun("s02", "Has to check"),
];

const QUESTIONS: { key: "acceptingNewMedicare" | "stocksK0001" | "servesPatientZip" | "acceptsAssignment"; label: string }[] = [
  { key: "acceptingNewMedicare", label: "Taking new Medicare patients" },
  { key: "stocksK0001", label: "Has a K0001 in stock" },
  { key: "servesPatientZip", label: "Delivers to 60625" },
  { key: "acceptsAssignment", label: "Accepts Medicare's price (assignment)" },
];
const FIELD: Record<string, string> = { ...Object.fromEntries(QUESTIONS.map((q) => [q.key, q.label.charAt(0).toLowerCase() + q.label.slice(1)])), deliveryBusinessDays: "days to deliver" };

const colour = { yes: "bg-ok text-white", no: "bg-bad text-white", unknown: "bg-ink-3 text-white" } as const;
function TriPick({ value, onChange, label }: { value: Tri; onChange: (v: Tri) => void; label: string }) {
  return (
    <span role="group" aria-label={label} className="flex shrink-0 overflow-hidden rounded-[3px] border border-ink/30 text-xs">
      {(["yes", "no", "unknown"] as const).map((v) => (
        <button key={v} type="button" aria-pressed={v === value} onClick={(e) => { if (e.detail) e.currentTarget.blur(); onChange(v); }} className={`border-l border-ink/30 px-2 py-0.5 first:border-l-0 ${v === value ? `font-medium ${colour[v]}` : "text-ink-3 hover:bg-wash"}`}>
          {v}
        </button>
      ))}
    </span>
  );
}

const Head = ({ n, children, tone = "text-ink" }: { n: string; children: string; tone?: string }) => (
  <h2 className={`mb-2 border-t-[3px] pt-2 text-[15px] font-semibold ${tone} ${tone === "text-model" ? "border-model" : "border-ink"}`}>
    <span className="mr-2 font-mono text-xs font-normal text-ink-3">{n}</span>
    {children}
  </h2>
);

export function Judge() {
  const [tab, setTab] = useState<"call" | "order">("call");
  return (
    <div>
      <div className="mb-4 text-[13px]">
        <Choices label="What came back" value={tab} onChange={setTab} options={[{ value: "call", label: "A supplier's phone call" }, { value: "order", label: "The doctor's signed order" }]} />
      </div>
      {tab === "call" ? <CallJudge /> : <OrderJudge />}
    </div>
  );
}

function CallJudge() {
  const [id, setId] = useState(EXAMPLES[0].id);
  const ex = EXAMPLES.find((e) => e.id === id)!;
  const [facts, setFacts] = useState<Facts>(ex.facts);
  const edited = QUESTIONS.some((q) => facts[q.key] !== ex.facts[q.key]) || facts.offeredHcpcs !== ex.facts.offeredHcpcs;
  const v = judgeSupplier(facts);
  const pick = (next: string) => {
    setId(next);
    setFacts(EXAMPLES.find((e) => e.id === next)!.facts);
  };

  return (
    <div>
      <div className="mb-4 text-[13px]">
        <Choices label="Example call" value={id} onChange={pick} options={EXAMPLES.map((e) => ({ value: e.id, label: e.label }))} />
      </div>
      <div className="grid grid-cols-1 gap-x-8 gap-y-6 lg:grid-cols-[1.15fr_1.1fr_0.9fr]">
        <div>
          <Head n="words">What was said</Head>
          <div className="max-h-[21rem] space-y-1.5 overflow-y-auto pr-2 text-[13px]" tabIndex={0} aria-label="Transcript">
            {ex.lines.map((l, i) => {
              const cut = l.indexOf(": ");
              const agent = l.startsWith("Agent");
              return (
                <p key={i} className={agent ? "text-ink-3" : ""}>
                  <span className="font-semibold">{agent ? "Agent" : "Supplier"}</span> {l.slice(cut + 2)}
                </p>
              );
            })}
          </div>
        </div>
        <div>
          <Head n="fields" tone="text-model">What the model may report</Head>
          <ul className="text-[13px]">
            {QUESTIONS.map((q) => (
              <li key={q.key} className="flex items-center justify-between gap-3 border-b border-rule py-2">
                {q.label}
                <TriPick label={q.label} value={facts[q.key]} onChange={(x) => setFacts({ ...facts, [q.key]: x })} />
              </li>
            ))}
            <li className="flex items-center justify-between gap-3 border-b border-rule py-2">
              Another code offered
              <button type="button" onClick={(e) => { if (e.detail) e.currentTarget.blur(); setFacts({ ...facts, offeredHcpcs: facts.offeredHcpcs ? null : "K0003" }); }} className="rounded-[3px] border border-ink/30 px-2 py-0.5 font-mono text-xs hover:bg-wash">
                {facts.offeredHcpcs ?? "none"}
              </button>
            </li>
            <li className="flex items-center justify-between gap-3 border-b border-rule py-2">
              Business days to deliver <span className="font-mono text-xs">{facts.deliveryBusinessDays ?? "not said"}</span>
            </li>
          </ul>
          <p className="mt-2 text-xs text-ink-3">{edited ? "You changed a field. The verdict is worked out again from your version." : "Click any answer to change it and watch the verdict."}</p>
        </div>
        <div aria-live="polite">
          <Head n="decision">What code concludes</Head>
          <p className={`text-[22px] font-semibold leading-tight ${v.status === "qualified" ? "text-ok" : v.status === "disqualified" ? "text-bad" : "text-ink"}`}>
            {v.status === "qualified" ? "Qualified" : v.status === "disqualified" ? "Ruled out" : "Not enough yet"}
          </p>
          <p className="mt-2 text-[14px] text-ink-2">
            {v.status === "qualified"
              ? "Four explicit yeses and a delivery time. It counts towards the two suppliers we want: one to use, one in reserve."
              : v.status === "disqualified"
                ? `${v.reason}. The next supplier on the list is called.`
                : `Call back later and ask only about: ${v.missing.map((m) => FIELD[m]).join(", ")}. After three calls without clear answers, the supplier is ruled out.`}
          </p>
          {id === "hard" && !edited && (
            <p className="mt-4 border-l-[3px] border-model pl-3 text-[13px] text-ink-2">
              This one caught us. “We take Medicare” is not the same as accepting its price, and the first version of the reader called it a yes. The hard-case test found it.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

const GOOD: OrderFields = {
  beneficiaryName: "Eleanor Martinez",
  mbi: null,
  orderDate: "2027-01-06",
  itemDescription: "Standard manual wheelchair",
  hcpcs: "K0001",
  quantity: 1,
  practitionerName: "Dr. Sarah Chen",
  practitionerNpi: "1234567893",
  signature: "handwritten",
  signatureDate: "2027-01-06",
};
const criterion = (status: Tri) => ({ status, evidence: null });

/** Each line of the page, and the versions of it a click steps through. */
const LINES: { label: string; options: Partial<OrderFields>[]; show: (f: OrderFields) => string }[] = [
  { label: "Patient", options: [{ beneficiaryName: "Eleanor Martinez" }, { beneficiaryName: "Elena Martin" }, { beneficiaryName: null }], show: (f) => f.beneficiaryName ?? "" },
  { label: "Date", options: [{ orderDate: "2027-01-06" }, { orderDate: null }], show: (f) => f.orderDate ?? "" },
  { label: "Item", options: [{ itemDescription: "Standard manual wheelchair", hcpcs: "K0001" }, { itemDescription: "Lightweight wheelchair", hcpcs: "K0003" }, { itemDescription: null, hcpcs: null }], show: (f) => [f.itemDescription, f.hcpcs].filter(Boolean).join(", ") },
  { label: "Quantity", options: [{ quantity: 1 }, { quantity: 2 }], show: (f) => String(f.quantity ?? "") },
  { label: "Doctor", options: [{ practitionerName: "Dr. Sarah Chen", practitionerNpi: "1234567893" }, { practitionerName: null, practitionerNpi: null }], show: (f) => (f.practitionerName ? `${f.practitionerName}, NPI ${f.practitionerNpi}` : "") },
  { label: "Signature", options: [{ signature: "handwritten" }, { signature: "stamp" }, { signature: "none" }, { signature: "electronic" }], show: (f) => f.signature },
];

function OrderJudge() {
  const [f, setF] = useState<OrderFields>(GOOD);
  const [note, setNote] = useState<NoteFindings>(() => Object.fromEntries(NOTE_CRITERIA.map((c) => [c, criterion("yes")])) as NoteFindings);
  const defects = validateOrder(f, ELEANOR);
  const missing = checkNote(note);
  const pass = !defects.length && !missing.length;

  const cycle = (options: Partial<OrderFields>[]) => {
    const at = options.findIndex((o) => Object.entries(o).every(([k, v]) => f[k as keyof OrderFields] === v));
    setF((now) => ({ ...now, ...options[(at + 1) % options.length] }));
  };

  return (
    <div className="grid grid-cols-1 gap-x-8 gap-y-6 lg:grid-cols-[1.05fr_1.2fr_0.95fr]">
      <div>
        <Head n="page">What the office faxed back</Head>
        <div className="border border-ink/40 bg-white px-5 pb-5 pt-4">
          <p className="text-[13px] font-semibold">Standard Written Order</p>
          <p className="mb-2 text-xs text-ink-3">Sunrise Family Medicine</p>
          {LINES.map((l) => (
            <button key={l.label} type="button" title="Click to change this line" onClick={(e) => { if (e.detail) e.currentTarget.blur(); cycle(l.options); }} className="flex w-full items-end gap-3 py-1.5 text-left hover:bg-wash">
              <span className="w-16 shrink-0 text-xs text-ink-3">{l.label}</span>
              <span className="min-h-[1.6em] flex-1 border-b border-ink/40 text-[13px]">
                {l.label !== "Signature" ? l.show(f) : f.signature === "handwritten" ? <span className="text-[19px] italic leading-none [font-family:'Snell_Roundhand','Segoe_Script',cursive]">Sarah Chen</span> : f.signature === "stamp" ? <span className="inline-block -rotate-2 border-2 border-ink-2 px-1.5 text-[11px] font-semibold text-ink-2">DR. S. CHEN</span> : f.signature === "electronic" ? <span className="text-xs">Electronically signed by Sarah Chen</span> : ""}
              </span>
            </button>
          ))}
        </div>
        <p className="mt-2 text-xs text-ink-3">Click a line to spoil it.</p>
      </div>

      <div>
        <Head n="fields" tone="text-model">What the model read from it</Head>
        <ul className="text-[13px]">
          {ORDER_CHECKS.map((c) => {
            const bad = c.defects.filter((d) => defects.includes(d));
            return (
              <li key={c.label} className="border-b border-rule py-1.5">
                <span className="flex gap-3">
                  <span className={`w-3 font-semibold ${bad.length ? "text-bad" : "text-ok"}`}>{bad.length ? "✗" : "✓"}</span>
                  <span className="w-20 shrink-0 text-ink-3">{c.label}</span>
                  <span className="min-w-0">{c.value(f) ?? "nothing"}</span>
                </span>
                {bad.map((d) => (
                  <span key={d} className="block pl-6 text-bad">{DEFECT_TEXT[d]}</span>
                ))}
              </li>
            );
          })}
        </ul>
        <p className="mb-1 mt-3 text-xs font-semibold text-ink-3">The visit note must show all five</p>
        <ul className="text-[13px]">
          {NOTE_CRITERIA.map((c) => (
            <li key={c} className="flex items-center justify-between gap-3 border-b border-rule py-1">
              {CRITERION_SHORT[c]}
              <TriPick label={CRITERION_SHORT[c]} value={note[c].status} onChange={(v) => setNote({ ...note, [c]: criterion(v) })} />
            </li>
          ))}
        </ul>
      </div>

      <div aria-live="polite">
        <Head n="decision">What code concludes</Head>
        <p className={`text-[22px] font-semibold leading-tight ${pass ? "text-ok" : "text-bad"}`}>{pass ? "Passes" : `${defects.length + missing.length} ${defects.length + missing.length === 1 ? "problem" : "problems"}`}</p>
        <p className="mt-2 text-[14px] text-ink-2">
          {pass
            ? "Faxed to the supplier with the visit note, and only now does the supplier learn her name."
            : "The supplier never sees it. The office is called and faxed this exact list. After two correction rounds that still fail, a person is asked."}
        </p>
        {!pass && (
          <button type="button" onClick={() => { setF(GOOD); setNote(Object.fromEntries(NOTE_CRITERIA.map((c) => [c, criterion("yes")])) as NoteFindings); }} className="mt-3 text-[13px] text-link hover:underline">
            Put the page right
          </button>
        )}
      </div>
    </div>
  );
}
