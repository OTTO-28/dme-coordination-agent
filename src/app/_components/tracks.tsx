/** The four tracks of the case: suppliers, the doctor's order, hand-off, the patient. */
import type { ReactNode } from "react";
import { NOTE_CRITERIA } from "@/core/facts";
import { POLICY } from "@/core/policy";
import { estimateCost } from "@/core/rules/cost";
import type { OrderDefect } from "@/core/rules/order";
import { formatDay, formatLocal, yearOf } from "@/core/time";
import type { CaseState, SupplierState } from "@/core/types";
import { CRITERION_SHORT, defectText, DISPOSITION, HANDOFF_STAGES, ORDER_CHECKS, ORDER_STAGES, SUPPLIER_STATUS } from "@/ui/describe";
import { Empty, Kv, Mark, Note, Section, Status, Steps, Tag, type Tone } from "./ui";

const miles = (km: number) => `${(km * 0.621).toFixed(1)} mi`;
const usd = (n: number) => `$${n.toFixed(2)}`;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function supplierTone(s: SupplierState, enough: boolean): Tone {
  if (s.status === "qualified") return "ok";
  if (s.status === "disqualified" || s.status === "failed") return "bad";
  if (s.status === "in_call" || (s.status === "retry" && !enough)) return "busy";
  return "idle";
}

/** The four questions code needs an explicit yes to, in the order they are asked. */
const CHECKS = [
  { key: "acceptingNewMedicare", head: "New patients", title: "Taking new Medicare patients" },
  { key: "stocksK0001", head: "K0001", title: "Has a K0001 standard manual wheelchair in stock" },
  { key: "servesPatientZip", head: "Her ZIP", title: "Delivers to the patient's ZIP" },
  { key: "acceptsAssignment", head: "Assignment", title: "Accepts Medicare assignment, so the patient pays only her 20%" },
] as const;

const th = "px-2 py-1.5 text-left text-xs font-medium text-ink-3";

export function Suppliers({ s }: { s: CaseState }) {
  const all = s.callOrder.map((id) => s.suppliers[id]);
  const rows = all.filter((x) => x.attempts > 0 || x.status === "in_call");
  const untried = all.filter((x) => !rows.includes(x));
  const qualified = all.filter((x) => x.status === "qualified").length;
  // Once we have a primary and a backup, a supplier still marked "call back" will not be rung.
  const enough = qualified >= POLICY.supplier.wanted;
  const lastCall = (id: string) =>
    Object.values(s.calls)
      .filter((c) => c.party.kind === "supplier" && c.party.id === id && c.disposition)
      .at(-1)?.disposition;

  return (
    <Section id="suppliers" title="Suppliers" aside={`${rows.length} of ${all.length} called, nearest first · ${qualified} qualified`}>
      {rows.length === 0 ? (
        <Empty>None called yet. The agent rings the nearest first, and stops once it has a primary and a backup.</Empty>
      ) : (
        <div className="-mx-2 overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-ink/20">
                <th className={th}>Supplier</th>
                <th className={th}>Outcome</th>
                {CHECKS.map((c) => (
                  <th key={c.key} title={c.title} className={`${th} cursor-help text-center`}>
                    {c.head}
                  </th>
                ))}
                <th title="Business days to deliver once they have the signed order" className={`${th} cursor-help text-right`}>
                  Days
                </th>
                <th className={th}>Reason</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((x) => {
                const role = x.id === s.primaryId ? "Primary" : x.id === s.backupId ? "Backup" : null;
                const status = x.status === "retry" && enough ? "Not needed" : SUPPLIER_STATUS[x.status];
                const noFacts = !CHECKS.some((c) => x.facts[c.key] && x.facts[c.key] !== "unknown");
                const disposition = lastCall(x.id);
                const why = x.reason ?? (noFacts && disposition && disposition !== "answered" ? cap(DISPOSITION[disposition]) : x.facts.summary) ?? "";
                const quiet = !role && x.status !== "in_call" && (x.status !== "retry" || enough);
                return (
                  <tr key={x.id} className="border-b border-rule align-baseline">
                    <td className="px-2 py-1.5">
                      <span className={role ? "font-semibold" : "font-medium"}>{x.name}</span> {role && <Tag strong={role === "Primary"}>{role}</Tag>}
                      <div className="font-mono text-[11px] text-ink-3">
                        {miles(x.distanceKm)} · {x.attempts} call{x.attempts === 1 ? "" : "s"}
                      </div>
                    </td>
                    <td className="px-2 py-1.5">
                      <Status tone={supplierTone(x, enough)}>{status}</Status>
                      {x.status === "retry" && x.nextAttemptAt && !enough && <div className="font-mono text-[11px] text-ink-3">{formatLocal(x.nextAttemptAt)}</div>}
                    </td>
                    {CHECKS.map((c) => (
                      <td key={c.key} className="px-2 py-1.5 text-center">
                        <Mark value={x.facts[c.key]} title={`${c.title}: ${x.facts[c.key] ?? "not asked"}`} />
                      </td>
                    ))}
                    <td className="px-2 py-1.5 text-right font-mono">{x.facts.deliveryBusinessDays ?? <span className="text-ink-3/50">–</span>}</td>
                    <td className={`max-w-72 px-2 py-1.5 text-xs ${quiet ? "text-ink-3" : "text-ink-2"}`}>{why}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {untried.length > 0 && rows.length > 0 && (
        <p className="mt-2 text-xs text-ink-2">
          {enough ? "Not called, because two had already qualified" : "Next in line"}: {untried.map((x) => x.name).join(", ")}.
        </p>
      )}
      <Note>Qualifying needs an explicit yes on all four checks. A dash means they did not say, and that is not a yes.</Note>
    </Section>
  );
}

function CheckRow({ ok, label, children }: { ok: boolean; label?: string; children?: ReactNode }) {
  return (
    <li className="flex items-baseline gap-2">
      <span className="w-3.5 shrink-0 text-center">
        <Mark value={ok ? "yes" : "no"} />
      </span>
      {label && <span className="w-[5.5rem] shrink-0 text-ink-3">{label}</span>}
      <span className={`min-w-0 ${ok ? "" : "text-bad"}`}>{children}</span>
    </li>
  );
}

function DocLink({ id }: { id: string }) {
  return (
    <a href={`/api/documents/${id}`} target="_blank" rel="noreferrer" className="text-xs font-normal text-link hover:underline">
      View the page
    </a>
  );
}

export function DoctorsOrder({ s }: { s: CaseState }) {
  const o = s.order;
  const order = o.signedOrder;
  const note = o.visitNote;
  const defects = (order?.defects ?? []) as OrderDefect[];
  const sub = "flex items-baseline justify-between gap-2 pb-1.5 font-semibold";
  return (
    <Section id="order" title="Doctor's written order" aside={`${s.intake.pcp.name}, ${s.intake.pcp.practice}`}>
      <Steps steps={ORDER_STAGES} current={o.stage} off={["not_started", "needs_correction"]} />
      <dl className="mt-3 space-y-0.5">
        <Kv k="Office contact">
          {o.office.contactName ?? <span className="text-ink-3">not known yet</span>}
          {o.office.faxNumber && (
            <>
              , fax <span className="font-mono">{o.office.faxNumber}</span>
            </>
          )}
        </Kv>
        <Kv k="So far">
          {o.calls} call{o.calls === 1 ? "" : "s"}, {o.packetsSent} fax{o.packetsSent === 1 ? "" : "es"}
          {o.nudges > 0 && <span className="text-bad">, {o.nudges} missed date{o.nudges > 1 ? "s" : ""}</span>}
          {o.corrections > 0 && `, ${o.corrections} correction${o.corrections > 1 ? "s" : ""} requested`}
          {o.patientLeverUsed && ". Eleanor was asked to call the office herself"}
        </Kv>
      </dl>

      <div className="mt-4 grid grid-cols-1 gap-x-8 gap-y-4 md:grid-cols-2">
        <div>
          <h3 className={sub}>
            Signed order: six required elements
            {order && <DocLink id={order.documentId} />}
          </h3>
          {!order ? (
            <Empty>Not received yet.</Empty>
          ) : !order.fields || !order.defects ? (
            <Empty>Received. Being read.</Empty>
          ) : (
            <ul className="space-y-0.5">
              {ORDER_CHECKS.map((c) => {
                const bad = c.defects.filter((d) => defects.includes(d));
                return (
                  <CheckRow key={c.label} ok={bad.length === 0} label={c.label}>
                    {bad.length ? bad.map(defectText).join(" ") : c.value(order.fields!)}
                  </CheckRow>
                );
              })}
            </ul>
          )}
        </div>
        <div>
          <h3 className={sub}>
            Visit note: does it show medical need?
            {note && <DocLink id={note.documentId} />}
          </h3>
          {!note ? (
            <Empty>Not received yet.</Empty>
          ) : !note.findings || !note.missing ? (
            <Empty>Received. Being read.</Empty>
          ) : (
            <ul className="space-y-0.5">
              {NOTE_CRITERIA.map((c) => {
                const ok = !note.missing!.includes(c);
                return (
                  <CheckRow key={c} ok={ok}>
                    <span title={note.findings![c].evidence ?? undefined}>
                      {CRITERION_SHORT[c]}
                      {!ok && ": not written in the note"}
                    </span>
                  </CheckRow>
                );
              })}
            </ul>
          )}
        </div>
      </div>
      <Note>The model reads each page into fields. Code checks them, before any supplier sees the paperwork.</Note>
    </Section>
  );
}

export function Handoff({ s }: { s: CaseState }) {
  const h = s.handoff;
  const sup = h.supplierId ? s.suppliers[h.supplierId] : s.primaryId ? s.suppliers[s.primaryId] : null;
  const dropped = Object.values(s.suppliers).filter((x) => x.status === "failed");
  const waitingOn = [
    s.order.stage !== "valid" && "a signed order that passes the checks",
    !s.primaryId && "a qualified supplier",
    s.patient.intro !== "done" && "Eleanor's answers",
  ].filter(Boolean);
  return (
    <Section id="handoff" title="Hand-off and delivery">
      <Steps steps={HANDOFF_STAGES} current={h.stage} off={["chasing", "checking_delivery"]} />
      <dl className="mt-3 space-y-0.5">
        <Kv k={h.supplierId ? "Supplier" : "Will go to"}>{sup?.name ?? <span className="text-ink-3">nobody yet</span>}</Kv>
        {h.stage === "idle" && waitingOn.length > 0 && <Kv k="Waiting for">{cap(waitingOn.join(", "))}</Kv>}
        {h.deliveryDate && (
          <Kv k="Delivery date">
            {formatDay(h.deliveryDate)}
            {h.reschedules > 0 && <span className="text-bad"> (moved {h.reschedules === 1 ? "once" : `${h.reschedules} times`})</span>}
          </Kv>
        )}
        {s.backupId && h.stage !== "delivered" && <Kv k="Backup">{s.suppliers[s.backupId].name}</Kv>}
        {dropped.map((x) => (
          <Kv key={x.id} k="Dropped">
            <span className="text-bad">{x.name}.</span> {x.reason}
          </Kv>
        ))}
      </dl>
      <Note>The order is for K0001. A supplier that proposes another billing code is dropped, not negotiated with.</Note>
    </Section>
  );
}

const QUESTIONS = [
  { key: "weightUnder250Lb", label: "Weighs under 250 lb, the K0001 limit" },
  { key: "canSelfPropelOrHasCaregiver", label: "Can self-propel, or has a caregiver" },
  { key: "homeAccessOk", label: "Has room at home for a wheelchair" },
  { key: "deductibleMet", label: "Has met this year's Part B deductible" },
] as const;

export function Patient({ s }: { s: CaseState }) {
  const p = s.patient;
  const cost = estimateCost(yearOf(s.asOf), p.facts.deductibleMet ?? "unknown");
  return (
    <Section id="patient" title="Eleanor" aside={p.intro === "done" ? "Reached by phone" : p.calls ? `${p.calls} call${p.calls === 1 ? "" : "s"}, not reached yet` : "Not called yet"}>
      <h3 className="pb-1.5 font-semibold">What she told us</h3>
      <ul className="space-y-0.5">
        {QUESTIONS.map((q) => {
          const v = p.facts[q.key];
          return (
            <li key={q.key} className="flex items-baseline gap-2">
              <span className="w-3.5 shrink-0 text-center">
                <Mark value={v} />
              </span>
              <span className={v === "yes" || v === "no" ? "" : "text-ink-3"}>
                {q.label}
                {v === "unknown" && p.intro === "done" && ": she was not sure"}
              </span>
            </li>
          );
        })}
      </ul>
      <h3 className="pb-1 pt-4 font-semibold">What she will owe</h3>
      <p>
        <span className="font-mono text-[15px] font-medium">{usd(cost.shareTotal)}</span> over 13 rental months, after which the chair is hers. That is her 20% of the rent Medicare approves:{" "}
        <span className="font-mono">{usd(cost.shareMonths1to3)}</span> a month for 3 months, then <span className="font-mono">{usd(cost.shareMonths4to13)}</span> for 10.
        {cost.deductibleMet !== "yes" && (
          <>
            {" "}
            If she has not met the <span className="font-mono">{usd(cost.deductible)}</span> deductible, up to <span className="font-mono">{usd(cost.worstCaseTotal)}</span>.
          </>
        )}
      </p>
      <Note>Arithmetic in code, on the {cost.year} Medicare fee schedule for Chicago.</Note>
    </Section>
  );
}
