"use client";
/**
 * The paperwork, in the order it moves. Pages that come back are pictures of
 * the PDFs the reader is given. What we send is stored as fields, so it is
 * laid out here. The numbers match the lists on the Medicare step.
 */
import Image from "next/image";
import { useState, type CSSProperties, type ReactNode } from "react";
import type { NoteFindings, OrderFields } from "@/core/facts";
import { NOTE_CRITERIA } from "@/core/facts";
import { DEFECT_TEXT, checkNote, validateOrder } from "@/core/rules/order";
import { formatLocal } from "@/core/time";
import { ELEANOR } from "@/sim/fixtures";
import { CRITERION_SHORT, ORDER_CHECKS } from "@/ui/describe";
import recorded from "@/walkthrough/faxes.json";
import { RULES } from "@/walkthrough/medicare";
import type { FaxId, FaxSample } from "@/walkthrough/names";
import { useBeat } from "./beat";

const SAMPLES = Object.fromEntries((recorded as unknown as FaxSample[]).map((s) => [s.id, s])) as Record<FaxId, FaxSample>;

const STEPS: { id: FaxId; tab: string; way: string; say: string }[] = [
  { id: "request", tab: "The request", way: "to the doctor", say: "Code fills in the order from the case file. The doctor only has to check it, sign it and add the visit note." },
  { id: "order", tab: "The signed order", way: "from the doctor", say: "Two pages come back. This one says what the doctor wants, and it needs all six." },
  { id: "note", tab: "The visit note", way: "from the doctor", say: "This one shows why she needs it. Whoever reads it has to quote the words behind each of the five." },
  { id: "stamped", tab: "A bad order", way: "from the doctor", say: "The same order in another run, with a rubber stamp where the signature should be." },
  { id: "correction", tab: "The correction", way: "to the doctor", say: "The office is told exactly what to fix, with the order filled in again. No supplier has seen the bad page." },
  { id: "handoff", tab: "The hand-off", way: "to the supplier", say: "Only a page that passed goes on. This is the first time a supplier learns her name." },
];

/** Where each numbered item sits on the page, as x and y on a 1236 × 790 picture. */
const ORDER_AT: [number, number][] = [[78, 252], [78, 349], [640, 349], [78, 301], [78, 398], [78, 507]];
const NOTE_AT: [number, number][] = [[78, 398], [78, 438], [78, 527], [78, 705], [78, 567]];
/** The six, in the order they are taught, matched to the checks the app shows elsewhere. */
const SIX = ["Patient", "Item", "Quantity", "Order date", "Practitioner", "Signature"].map((label, i) => ({ head: RULES[0].items[i].head, check: ORDER_CHECKS.find((c) => c.label === label)! }));

const Num = ({ n, bad = false }: { n: number; bad?: boolean }) => (
  <span className={`inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[3px] text-[11px] font-semibold text-white ${bad ? "bg-bad" : "bg-ink"}`}>{n}</span>
);

export function Faxes() {
  const [at, setAt] = useState(0);
  const step = STEPS[at];
  const sample = SAMPLES[step.id];
  useBeat(() => {
    if (at === STEPS.length - 1) return false;
    setAt(at + 1);
    return true;
  });

  return (
    <div className="grid grid-cols-1 gap-x-8 gap-y-5 lg:grid-cols-[170px_1.45fr_1fr]">
      <ol className="text-[13px]">
        {STEPS.map((s, i) => (
          <li key={s.id}>
            <button type="button" aria-pressed={i === at} onClick={(e) => { if (e.detail) e.currentTarget.blur(); setAt(i); }} className={`block w-full border-l-[3px] py-1.5 pl-3 text-left hover:bg-wash ${i === at ? "border-ink" : "border-rule text-ink-2"}`}>
              <span className={i === at ? "font-semibold" : ""}>{s.tab}</span>
              <span className="block text-xs text-ink-3">{SAMPLES[s.id].direction === "out" ? "→" : "←"} {s.way}</span>
            </button>
          </li>
        ))}
      </ol>

      {/* What we send comes in from our side, what they send from theirs. */}
      <div key={step.id} className="wt-slide" style={{ "--from": sample.direction === "out" ? "-60px" : "60px" } as CSSProperties}>{sample.direction === "in" ? <Picture id={step.id} sample={sample} /> : <Sent sample={sample} />}</div>

      <div aria-live="polite" className="text-[13px]">
        <p className="mb-3 text-[14px] leading-relaxed text-ink-2">{step.say}</p>
        {step.id === "order" || step.id === "stamped" ? <OrderList fields={sample.content.truth as OrderFields} /> : step.id === "note" ? <NoteList findings={sample.content.truth as NoteFindings} /> : <SentList id={step.id} />}
      </div>
    </div>
  );
}

function Picture({ id, sample }: { id: FaxId; sample: FaxSample }) {
  const marks = id === "note" ? NOTE_AT : ORDER_AT;
  const defects = id === "note" ? [] : validateOrder(sample.content.truth as OrderFields, ELEANOR);
  return (
    <figure>
      <div className="relative aspect-[1236/790] overflow-hidden border border-ink/40 bg-white">
        <Image src={`/faxes/${id}.png`} alt={String(sample.content.text)} width={1236} height={1600} unoptimized priority className="block h-auto w-full" />
        {marks.map(([x, y], i) => (
          <span key={i} aria-hidden className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${(x / 1236) * 100}%`, top: `${(y / 790) * 100}%` }}>
            <Num n={i + 1} bad={id !== "note" && SIX[i].check.defects.some((d) => defects.includes(d))} />
          </span>
        ))}
      </div>
      <figcaption className="mt-1.5 text-xs text-ink-3">
        A real PDF from the simulated office; the numbers are added here. In the live demo Gemini reads this page as an image.{" "}
        <a href={`/faxes/${id}.pdf`} target="_blank" rel="noreferrer" className="text-link hover:underline">Open the PDF</a>
      </figcaption>
    </figure>
  );
}

function OrderList({ fields }: { fields: OrderFields }) {
  const defects = validateOrder(fields, ELEANOR);
  return (
    <>
      <ol>
        {SIX.map(({ head, check }, i) => {
          const bad = check.defects.filter((d) => defects.includes(d));
          return (
            <li key={head} className="border-t border-rule py-1.5">
              <span className="flex gap-2.5">
                <Num n={i + 1} bad={bad.length > 0} />
                <span className="w-[92px] shrink-0 font-medium">{head}</span>
                <span className="min-w-0 text-ink-2">{check.value(fields) ?? "nothing"}</span>
              </span>
              {bad.map((d) => <span key={d} className="block pl-7 text-bad">{DEFECT_TEXT[d]}</span>)}
            </li>
          );
        })}
      </ol>
      <p className={`mt-3 border-t border-ink pt-2 text-[15px] font-semibold ${defects.length ? "text-bad" : "text-ok"}`}>{defects.length ? "Sent back" : "All six are there"}</p>
    </>
  );
}

function NoteList({ findings }: { findings: NoteFindings }) {
  const missing = checkNote(findings);
  return (
    <>
      <ol>
        {NOTE_CRITERIA.map((c, i) => (
          <li key={c} className="flex gap-2.5 border-t border-rule py-1.5">
            <Num n={i + 1} bad={missing.includes(c)} />
            <span>
              <span className="font-medium">{CRITERION_SHORT[c]}</span>
              {findings[c].evidence && <span className="block text-xs text-ink-3">“{findings[c].evidence}”</span>}
            </span>
          </li>
        ))}
      </ol>
      <p className={`mt-3 border-t border-ink pt-2 text-[15px] font-semibold ${missing.length ? "text-bad" : "text-ok"}`}>{missing.length ? "Sent back" : "All five are shown"}</p>
    </>
  );
}

interface Out {
  title: string;
  to: string | { practice: string; attention: string; fax: string };
  standardWrittenOrder?: { beneficiaryName: string; orderDate: string; itemDescription: string; hcpcs: string; quantity: number; practitionerName: string; signature: string };
  alsoNeeded?: { what: string; mustShow: string[] };
  problemsFound?: { order: string[]; visitNote: string[] };
  authorisation?: string;
  returnTo?: string;
  patient?: { name: string; address: string; phone: string; coverage: string };
  item?: { description: string; hcpcs: string; quantity: number };
  ask?: string[];
}

const Line = ({ label, n, children }: { label: string; n?: number; children: ReactNode }) => (
  <p className="flex items-baseline gap-2 py-[3px]">
    {n && <Num n={n} />}
    <span><b className="font-semibold">{label}:</b> {children}</span>
  </p>
);

/** What we send, laid out from the stored fields. */
function Sent({ sample }: { sample: FaxSample }) {
  const c = sample.content as unknown as Out;
  const o = c.standardWrittenOrder;
  const problems = [...(c.problemsFound?.order ?? []), ...(c.problemsFound?.visitNote ?? [])];
  return (
    <figure>
      <div className="border border-ink/40 bg-white px-7 pb-5 pt-3 text-[13px] leading-snug [font-family:Helvetica,Arial,sans-serif]">
        <p className="mb-3 border-b border-ink/40 pb-1.5 font-mono text-[10.5px] text-ink-3">
          {formatLocal(sample.at)} &nbsp; TO: {typeof c.to === "string" ? c.to : `${c.to.practice} ${c.to.fax}, attention ${c.to.attention}`}
        </p>
        <h2 className="mb-2 text-[17px] font-bold">{c.title}</h2>
        {problems.length > 0 && (
          <div className="mb-2 border-l-[3px] border-bad pl-3">
            <p className="font-semibold">Please fix</p>
            {problems.map((p) => <p key={p}>{p}</p>)}
          </div>
        )}
        {o && (
          <>
            <Line n={1} label="Patient">{o.beneficiaryName}</Line>
            <Line n={2} label="Item">{o.itemDescription} ({o.hcpcs})</Line>
            <Line n={3} label="Quantity">{o.quantity}</Line>
            <Line n={4} label="Order date">{o.orderDate}</Line>
            <Line n={5} label="Practitioner">{o.practitionerName}</Line>
            <Line n={6} label="Signature">{o.signature}</Line>
          </>
        )}
        {c.alsoNeeded && (
          <div className="mt-2 border-t border-rule pt-2">
            <p className="font-semibold">{c.alsoNeeded.what}. It must show:</p>
            <ol className="ml-4 list-decimal text-[12px]">{c.alsoNeeded.mustShow.map((m) => <li key={m}>{m}</li>)}</ol>
          </div>
        )}
        {c.patient && (
          <>
            <Line label="Patient">{c.patient.name}</Line>
            <Line label="Address">{c.patient.address}</Line>
            <Line label="Phone">{c.patient.phone}</Line>
            <Line label="Coverage">{c.patient.coverage}</Line>
          </>
        )}
        {c.item && <Line label="Item">{c.item.description} ({c.item.hcpcs}), quantity {c.item.quantity}</Line>}
        {c.ask && (
          <>
            <Line label="Attached">the signed order and the visit note</Line>
            <div className="mt-2 border-t border-rule pt-2">
              <p className="font-semibold">Please</p>
              <ol className="ml-4 list-decimal">{c.ask.map((a) => <li key={a}>{a}</li>)}</ol>
            </div>
          </>
        )}
        {(c.authorisation || c.returnTo) && <p className="mt-2 text-[12px] text-ink-3">{c.authorisation} {c.returnTo}</p>}
      </div>
      <figcaption className="mt-1.5 text-xs text-ink-3">The wording is what the system stored for this fax; the layout is drawn here. No real fax is sent.</figcaption>
    </figure>
  );
}

const NOTES: Partial<Record<FaxId, { head: string; text: string }[]>> = {
  request: [
    { head: "Filled in by code", text: "The patient, the code and the quantity are right before anyone sees the page. No model writes any of it." },
    { head: "To a named person", text: "The agent calls first and asks who handles orders. A fax to “the office” is the one that gets lost." },
    { head: "Both pages at once", text: "The order and the visit note are asked for together, so the office is not chased twice." },
    { head: "Assumed", text: "Eleanor's signed permission to share her records is taken as already collected. The prototype does not attach a real form." },
  ],
  correction: [
    { head: "Says exactly what is wrong", text: "The “Please fix” line comes from the check that failed, not from a model." },
    { head: "After a phone call", text: "The agent rings the office first, then sends this." },
    { head: "It stops", text: "After two rounds that still fail, a person is asked and gets the list of problems." },
  ],
  handoff: [
    { head: "Sent last on purpose", text: "Suppliers are asked about stock and price without her name. Only the chosen one gets this page." },
    { head: "Three things to confirm", text: "The same code, Medicare's price for all 13 months, and a date. The date becomes a promise the agent checks." },
    { head: "If they swap the code", text: "The supplier is dropped before delivery and the one in reserve is used." },
  ],
};

function SentList({ id }: { id: FaxId }) {
  return (
    <dl>
      {NOTES[id]!.map((n) => (
        <div key={n.head} className="border-t border-rule py-2">
          <dt className="font-medium">{n.head}</dt>
          <dd className="text-ink-2">{n.text}</dd>
        </div>
      ))}
    </dl>
  );
}
