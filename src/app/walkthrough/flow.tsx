"use client";
/**
 * The recorded case as a moving picture: who is talking to whom, what is
 * travelling between them, and what the agent has in hand. Every movement is
 * one event from the log (`motions` in walkthrough/model.ts), and every word
 * at rest is read from the case state after that event.
 */
import type { CSSProperties, ReactNode } from "react";
import { formatDay } from "@/core/time";
import type { CaseState, Party, SupplierState } from "@/core/types";
import { motions, placeOf, type Frame, type Motion, type Place } from "@/walkthrough/model";
import { Glyph } from "./glyphs";
import { BAD, HUMAN, INK, INK2, INK3, LINK, MODEL, OK, RULE, Text } from "./svg";

const W = 1160;
const H = 384;
/** Left column, the agent, and the supplier list. */
const L = { x: 6, w: 214 };
const A = { x: 404, w: 252, y: 10, h: 364 };
const S = { x: 866, y: 24, row: 29.6 };
const BOXES = { patient: { y: 10, h: 118 }, person: { y: 152, h: 70 }, pcp: { y: 246, h: 128 } };

type Spot = [number, number];
/** The two ends of the line between the agent and a place, just clear of both boxes. */
function line(at: Place, order: string[]): { near: Spot; far: Spot } {
  if (at === "patient" || at === "pcp" || at === "person") {
    const b = BOXES[at];
    const y = b.y + b.h / 2;
    return { near: [A.x, y], far: [L.x + L.w, y] };
  }
  return { near: [A.x + A.w, A.y + A.h / 2], far: [S.x - 10, S.y + (order.indexOf(at) + 0.5) * S.row] };
}
/** A point part of the way along, so things rest beside a box and not on top of it. */
/** Where the delivered chair comes to rest: inside Eleanor's box. */
const CHAIR_HOME: Spot = [L.x + L.w - 38, BOXES.patient.y + BOXES.patient.h - 36];
const along = ([x0, y0]: Spot, [x1, y1]: Spot, t: number): Spot => [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t];

const fly = (a: Spot, b: Spot, d: number, extra: Record<string, string> = {}) =>
  ({ "--x0": `${a[0]}px`, "--y0": `${a[1]}px`, "--x1": `${b[0]}px`, "--y1": `${b[1]}px`, "--d": `${d}ms`, ...extra }) as CSSProperties;

/** Text over lines needs a white edge to stay readable. */
function Tag({ children, y = -16, fill = INK }: { children: ReactNode; y?: number; fill?: string }) {
  return (
    <text y={y} textAnchor="middle" fontSize={12} fontWeight={600} fill={fill} stroke="#fff" strokeWidth={4} paintOrder="stroke">
      {children}
    </text>
  );
}

/** `above` is the height taken up by everything else on the screen, so the whole picture fits on a short laptop. */
export function Flow({ fr, at, dwell, above }: { fr: Frame[]; at: number; dwell: number; above: number }) {
  const { s } = fr[at];
  const order = s.callOrder;
  const moving = motions(fr, at);
  const talking = Object.values(s.calls).filter((c) => !c.disposition).map((c) => placeOf(c.party));
  const asked = s.escalations.find((e) => e.status === "open");
  const everyone: Place[] = ["patient", "pcp", ...(order as Place[])];

  return (
    <div className="overflow-x-auto">
      <svg viewBox={`0 0 ${W} ${H}`} style={{ minWidth: 900, maxHeight: `max(330px, calc(100vh - ${above}px))` }} className="block w-full select-none" role="img" aria-label="The agent in the middle, Eleanor and her doctor's office on the left, twelve suppliers on the right">
        {everyone.map((p) => {
          const { near, far } = line(p, order);
          const live = talking.includes(p);
          const chosen = p === s.primaryId;
          return (
            <g key={p}>
              <line x1={near[0]} y1={near[1]} x2={far[0]} y2={far[1]} className="wt-ease" stroke={live ? LINK : chosen ? OK : RULE} strokeWidth={live ? 2 : chosen ? 1.8 : 1} />
              {live && (
                <>
                  <circle r={3.2} fill={LINK} className="wt-loop" style={fly(near, far, 1100)} />
                  <circle r={3.2} fill={LINK} className="wt-loop" style={fly(far, near, 1100, { "--w": "-0.55s" })} />
                </>
              )}
            </g>
          );
        })}
        {(asked || moving.some((m) => m.what === "ask")) && <line x1={A.x} x2={L.x + L.w} y1={187} y2={187} stroke={HUMAN} strokeWidth={1.8} className="wt-show" />}

        <Eleanor s={s} live={talking.includes("patient")} arriving={moving.some((m) => m.what === "chair")} />
        <Person asked={asked?.brief.decisionNeeded} />
        <Office s={s} live={talking.includes("pcp")} />
        {/* The chair passes behind the agent: it goes from the supplier to her, not through our hands. */}
        <g key={`chair${at}`}>
          {moving.filter((m) => m.what === "chair").map((m) => (
            <Moving key={m.what} m={m} order={order} dwell={dwell} />
          ))}
        </g>
        <Agent s={s} reading={moving.find((m) => m.what === "read")} at={at} source={reads(fr[at])} dwell={dwell} />

        <Text x={S.x - 6} y={14} lines="12 suppliers, nearest first" size={12} weight={600} fill={INK3} />
        {order.map((id, i) => (
          <Supplier key={id} s={s} x={s.suppliers[id]} y={S.y + i * S.row} />
        ))}

        {/* Keyed by the event, so stepping back or forward plays it again. */}
        <g key={at}>
          {moving.filter((m) => m.what !== "chair").map((m) => (
            <Moving key={m.what} m={m} order={order} dwell={dwell} />
          ))}
        </g>
      </svg>
    </div>
  );
}

function reads({ e: { event: e }, s }: Frame): string {
  if (e.type === "document.extracted") return e.kind === "signed_order" ? "reads the order" : "reads the visit note";
  if (e.type !== "call.facts_extracted") return "";
  const p: Party = s.calls[e.callId].party;
  return p.kind === "patient" ? "reads Eleanor's call" : p.kind === "pcp" ? "reads the office's call" : "reads the supplier's call";
}

function Moving({ m, order, dwell }: { m: Motion; order: string[]; dwell: number }) {
  const d = Math.min(900, dwell * 0.75);
  if (m.what === "read") return null; // drawn inside the agent
  if (m.what === "chair") {
    // It has to be home before the next event replaces this one, at any speed.
    const { far } = line(m.from, order);
    return (
      <g className="wt-fly" style={fly([far[0] - 20, far[1]], CHAIR_HOME, Math.min(1300, dwell * 0.8))}>
        <Glyph what="chair" color={OK} size={1.3} />
      </g>
    );
  }
  if (m.what === "miss" || m.what === "alarm") {
    const { near, far } = line(m.from, order);
    const [x, y] = along(far, near, m.from.startsWith("s") ? 0.14 : 0.2);
    return (
      <g transform={`translate(${x} ${y})`}>
        <circle r={10} fill="none" stroke={BAD} strokeWidth={2} className="wt-ring" />
        <g className="wt-pop">
          <Glyph what={m.what} color={BAD} />
        </g>
        <g className="wt-show">
          <Tag fill={BAD}>{m.label}</Tag>
        </g>
      </g>
    );
  }
  const place = m.from === "agent" ? m.to : m.from;
  const { near, far } = line(place, order);
  // Rest a little short of the end, where the label has room.
  const [a, b] = m.from === "agent" ? [near, along(far, near, 0.25)] : [far, along(near, far, 0.25)];
  return (
    <g className="wt-fly" style={fly(a, b, d)}>
      <Glyph what={m.what} color={m.what === "ask" ? HUMAN : m.what === "ring" || m.what === "words" ? LINK : INK} />
      {m.label && <Tag fill={m.what === "ask" ? HUMAN : INK}>{m.label}</Tag>}
    </g>
  );
}

// ── The parties ───────────────────────────────────────────────────────────

function Panel({ y, h, stroke = INK, live = false, children }: { y: number; h: number; stroke?: string; live?: boolean; children: ReactNode }) {
  return (
    <g>
      <rect x={L.x} y={y} width={L.w} height={h} rx={3} fill="#fff" className="wt-ease" stroke={live ? LINK : stroke} strokeWidth={live ? 2.2 : 1.5} />
      {children}
    </g>
  );
}

/** The promise code is watching for this party, or the one it last broke. */
function Watching({ s, kind, x, y }: { s: CaseState; kind: "pcp" | "patient"; x: number; y: number }) {
  const c = s.commitments.filter((c) => (kind === "pcp" ? c.by.kind === "pcp" : c.kind === "deliver_equipment") && c.status !== "void").at(-1);
  if (!c) return null;
  const color = c.status === "open" ? LINK : c.status === "kept" ? OK : BAD;
  const what = kind === "pcp" ? "Order" : "Chair";
  const text = c.status === "open" ? `${what} due, check ${formatDay(c.dueAt).split(",").slice(-1)[0].trim()}` : c.status === "kept" ? "Promise kept" : kind === "pcp" ? "Promise missed" : "The chair did not come";
  return (
    <g key={`${c.id}${c.status}`} className="wt-show">
      <g transform={`translate(${x + 7} ${y - 4})`}>
        <Glyph what="alarm" color={color} size={0.62} />
      </g>
      <Text x={x + 20} y={y} lines={text} size={12} weight={600} fill={color} />
    </g>
  );
}

function Eleanor({ s, live, arriving }: { s: CaseState; live: boolean; arriving: boolean }) {
  const { y, h } = BOXES.patient;
  const done = s.status === "delivered";
  const last = s.patient.sms.at(-1);
  const state = done ? "Her wheelchair is here" : live ? "On the phone" : s.patient.intro === "done" ? "Knows the plan" : s.patient.attempts ? `Missed ${s.patient.attempts} call${s.patient.attempts > 1 ? "s" : ""}` : "Waiting for a wheelchair";
  return (
    <Panel y={y} h={h} live={live} stroke={done ? OK : INK}>
      <Text x={L.x + 14} y={y + 25} lines="Eleanor" size={15} weight={600} fill={INK} />
      <Text x={L.x + 14} y={y + 45} lines={state} size={12.5} fill={done ? OK : !live && s.patient.intro === "pending" && s.patient.attempts ? BAD : INK2} weight={done ? 600 : 400} />
      {last && (
        <Text key={last.kind + last.at} x={L.x + 14} y={y + 66} lines={`Last text: ${last.kind.replaceAll("_", " ")}`} size={12} fill={INK3} />
      )}
      {!done && <Watching s={s} kind="patient" x={L.x + 14} y={y + h - 14} />}
      {/* Once it has arrived it stays. While it is on its way, the moving one is the only one. */}
      {done && !arriving && (
        <g transform={`translate(${CHAIR_HOME[0]} ${CHAIR_HOME[1]})`}>
          <Glyph what="chair" color={OK} size={1.3} />
        </g>
      )}
    </Panel>
  );
}

function Office({ s, live }: { s: CaseState; live: boolean }) {
  const { y, h } = BOXES.pcp;
  const { office, stage } = s.order;
  const who = office.contactName ? `${office.contactName}${office.faxNumber ? `, fax ${office.faxNumber}` : ""}` : "Nobody reached yet";
  const sentBack = stage === "awaiting_documents" && s.order.signedOrder && !s.order.signedOrder.defects;
  const word = sentBack ? "Sent the pages back" : { not_started: "Nothing in writing yet", contacting_office: "Asking for the order", awaiting_documents: "Has the request", needs_correction: "Asked to fix the order", valid: "Order signed and correct" }[stage];
  return (
    <Panel y={y} h={h} live={live}>
      <Text x={L.x + 14} y={y + 25} lines="Doctor's office" size={15} weight={600} fill={INK} />
      <Text x={L.x + 14} y={y + 45} lines={live ? "On the phone" : who} size={12.5} />
      <Text x={L.x + 14} y={y + 66} lines={word} size={12} fill={stage === "valid" ? OK : INK3} weight={stage === "valid" ? 600 : 400} />
      <Watching s={s} kind="pcp" x={L.x + 14} y={y + h - 14} />
    </Panel>
  );
}

function Person({ asked }: { asked?: string }) {
  const { y, h } = BOXES.person;
  const words = (asked ?? "").split(" ");
  const cut = words.findIndex((_, i) => words.slice(0, i + 1).join(" ").length > 33);
  const lines = !asked ? ["Not needed so far"] : cut < 0 ? [asked] : [words.slice(0, cut).join(" "), words.slice(cut).join(" ")];
  return (
    <Panel y={y} h={h} stroke={asked ? HUMAN : RULE}>
      <Text x={L.x + 14} y={y + 23} lines="A person" size={14} weight={600} fill={asked ? HUMAN : INK3} />
      <Text x={L.x + 14} y={y + 41} lines={lines} size={12} fill={asked ? INK2 : INK3} />
    </Panel>
  );
}

const TILE: Record<SupplierState["status"], { fill: string; stroke: string; text: string }> = {
  untried: { fill: "#fff", stroke: RULE, text: INK3 },
  in_call: { fill: LINK, stroke: LINK, text: INK },
  retry: { fill: "#fff", stroke: INK2, text: INK2 },
  qualified: { fill: OK, stroke: OK, text: INK },
  disqualified: { fill: "#fff", stroke: BAD, text: INK3 },
  failed: { fill: BAD, stroke: BAD, text: INK3 },
};

function Supplier({ s, x, y }: { s: CaseState; x: SupplierState; y: number }) {
  const live = Object.values(s.calls).some((c) => !c.disposition && c.party.kind === "supplier" && c.party.id === x.id);
  const t = TILE[live ? "in_call" : x.status];
  const sent = s.handoff.supplierId === x.id;
  const says = live
    ? "On the phone"
    : x.status === "disqualified"
      ? (x.reason ?? "Ruled out").split(/[:,]/)[0]
      : x.status === "failed"
        ? "Dropped"
        : x.status === "retry"
          ? (s.backupId ? "Call back if needed" : "Call back later")
          : x.status === "qualified"
            ? sent && s.status === "delivered"
              ? "Delivered the chair"
              : sent && s.handoff.deliveryDate
                ? `Has the order, promised ${formatDay(s.handoff.deliveryDate)}`
                : sent
                  ? "Has the order"
                  : x.id === s.primaryId
                    ? "Qualified, first choice"
                    : x.id === s.backupId
                      ? "Qualified, in reserve"
                      : "Qualified"
            : "";
  const c = x.status === "qualified" && !live ? OK : x.status === "disqualified" || x.status === "failed" ? (live ? LINK : BAD) : live ? LINK : INK3;
  return (
    <g>
      {x.reason && <title>{x.reason}</title>}
      <rect x={S.x - 6} y={y + 5} width={10} height={10} fill={t.fill} stroke={t.stroke} strokeWidth={1.5} className="wt-ease" />
      <Text x={S.x + 14} y={y + (says ? 12 : 15)} lines={x.name} size={12.5} weight={x.status === "qualified" || live ? 600 : 400} fill={t.text} />
      {says && (
        <g key={says} className="wt-show">
          <Text x={S.x + 14} y={y + 24.5} lines={says} size={11} fill={c} />
        </g>
      )}
    </g>
  );
}

// ── The agent ─────────────────────────────────────────────────────────────

type Slot = { label: string; value: string; state: "none" | "wait" | "ok" | "bad" };

/** What it needs in hand before it can hand off, and then the hand-off itself. */
function slots(s: CaseState): Slot[] {
  const o = s.order;
  const page = (got: boolean, problems?: string[]): Slot["state"] => (!got ? (o.packetsSent ? "wait" : "none") : problems === undefined ? "wait" : problems.length ? "bad" : "ok");
  const word = (st: Slot["state"], got: boolean) => (st === "ok" ? "passes" : st === "bad" ? "does not pass" : got ? "arrived" : st === "wait" ? "asked for" : "not yet");
  const order = page(!!o.signedOrder, o.signedOrder?.defects);
  const note = page(!!o.visitNote, o.visitNote?.missing);
  const calling = Object.values(s.suppliers).some((x) => x.status === "in_call");
  const none = Object.values(s.suppliers).every((x) => x.status === "disqualified" || x.status === "failed");
  const h = s.handoff;
  const ready = s.primaryId !== null && order === "ok" && note === "ok" && s.patient.intro === "done";
  return [
    { label: "A supplier", value: s.primaryId ? (s.backupId ? "found, plus a reserve" : "found") : calling ? "calling" : none ? "none of the twelve can" : "not yet", state: s.primaryId ? "ok" : calling ? "wait" : none ? "bad" : "none" },
    { label: "Signed order", value: word(order, !!o.signedOrder), state: order },
    { label: "Visit note", value: word(note, !!o.visitNote), state: note },
    { label: "Eleanor's answers", value: s.patient.intro === "done" ? "recorded" : "not yet", state: s.patient.intro === "done" ? "ok" : "none" },
    {
      label: "The chair",
      value: { idle: ready ? "ready to hand off" : "waits for all four", packet_sent: "order sent on", scheduled: "date promised", checking_delivery: "did it arrive?", chasing: "late, chasing", delivered: "delivered" }[h.stage],
      state: h.stage === "delivered" ? "ok" : h.stage === "chasing" ? "bad" : h.stage === "idle" ? "none" : "wait",
    },
  ];
}

function Agent({ s, reading, at, source, dwell }: { s: CaseState; reading?: Motion; at: number; source: string; dwell: number }) {
  const { x, y, w, h } = A;
  const pale = "#a9afb8";
  const tone = { none: "#6b717c", wait: "#8fb0ff", ok: "#7ed0a0", bad: "#ff9c92" };
  // Code's verdict comes after the reading, never with it.
  const after = { "--w": `${Math.round(dwell * 0.42)}ms` } as CSSProperties;
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={3} fill={INK} />
      <Text x={x + 16} y={y + 26} lines="The agent" size={15} weight={600} fill="#fff" />
      <Text x={x + 16} y={y + 44} lines="has in hand" size={12} fill={pale} />
      {slots(s).map((t, i) => {
        const top = y + 60 + i * 38 + (i === 4 ? 8 : 0);
        return (
          <g key={t.label}>
            {i === 4 && <line x1={x + 16} x2={x + w - 16} y1={top - 6} y2={top - 6} stroke="#454b55" />}
            <rect x={x + 16} y={top + 5} width={14} height={14} rx={1.5} className="wt-ease" fill={t.state === "ok" ? tone.ok : "none"} stroke={tone[t.state]} strokeWidth={1.6} />
            {t.state === "ok" && <path d={`M${x + 19},${top + 12} l3,3.4 l5,-7`} fill="none" stroke={INK} strokeWidth={2} />}
            {t.state === "bad" && <path d={`M${x + 20},${top + 9} l6,6 m0,-6 l-6,6`} stroke={tone.bad} strokeWidth={1.8} />}
            <Text x={x + 40} y={top + 11} lines={t.label} size={13} weight={600} fill={t.state === "none" ? pale : "#fff"} />
            <g key={t.value} className="wt-show">
              <Text x={x + 40} y={top + 26} lines={t.value} size={11.5} fill={t.state === "none" ? "#8a909a" : tone[t.state]} />
            </g>
          </g>
        );
      })}

      <rect x={x + 10} y={y + h - 88} width={w - 20} height={78} rx={2} fill="#fff" />
      {reading ? (
        <g key={at}>
          <g transform={`translate(${x + 32} ${y + h - 66})`}>
            <Glyph what="page" color={MODEL} />
            <line x1={-11} x2={11} stroke={MODEL} strokeWidth={2} className="wt-scan" />
          </g>
          <Text x={x + 52} y={y + h - 62} lines={["Model"]} size={12} weight={600} fill={MODEL} />
          <Text x={x + 94} y={y + h - 62} lines={source} size={12} />
          <g className="wt-rise" style={after}>
            <rect x={x + 25} y={y + h - 40} width={14} height={14} fill={INK} />
            <Text x={x + 52} y={y + h - 28} lines="Code" size={12} weight={600} fill={INK} />
            <Text x={x + 94} y={y + h - 28.5} lines={reading.label ?? ""} size={13.5} weight={600} fill={reading.outcome === "good" ? OK : reading.outcome === "bad" ? BAD : INK} />
          </g>
        </g>
      ) : (
        <Text x={x + 22} y={y + h - 56} lines={["Model reads, code decides.", "Shown here at each reading."]} size={12} fill={INK3} gap={1.5} />
      )}
    </g>
  );
}
