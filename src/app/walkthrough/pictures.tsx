"use client";
/** The three big diagrams: the job, where the model sits, and what runs where. */
import { useState } from "react";
import { distanceKm } from "@/core/rules/suppliers";
import { checkWording } from "@/core/rules/wording";
import { DIRECTORY, ELEANOR } from "@/sim/fixtures";
import { Choices } from "./beat";
import { Arrow, Box, Canvas, INK, INK2, INK3, MODEL, RULE, Text, type Kind } from "./svg";

// ── 1. The job ────────────────────────────────────────────────────────────

const MILES = DIRECTORY.map((d) => ({ id: d.id, mi: distanceKm(ELEANOR.patient.zip, d.zip) / 1.609 })).sort((a, b) => a.mi - b.mi);

export function Job() {
  const far = MILES[MILES.length - 1].mi;
  return (
    <Canvas w={1160} h={470} label="The agent sits between Eleanor, her doctor's office and twelve suppliers. Medicare pays only if the order, the supplier and the code line up.">
      <Box x={10} y={130} w={230} h={122} title="Eleanor Martinez, 72" lines={["Needs a standard wheelchair.", "Original Medicare, nothing", "to cover the other 20%."]} />
      <Box x={470} y={130} w={220} h={122} kind="ink" title="The agent" lines={["Keeps the whole case.", "Notices when something", "that was promised does not", "happen."]} />
      <Box x={880} y={10} w={270} h={100} title="Doctor's office" lines={["The doctor said yes out loud.", "Nobody has written it down."]} />
      <Box x={880} y={190} w={270} h={150} title="12 suppliers" lines={["A name, a phone number and an", "address. No stock, no website, no API."]} />

      {MILES.map((m, i) => (
        <rect key={m.id} x={896 + (m.mi / far) * 220} y={272 + (i % 3) * 13} width={9} height={9} fill={INK} />
      ))}
      <line x1={896} x2={1134} y1={318} y2={318} stroke={INK3} />
      <Text x={896} y={332} lines="near her" size={11} fill={INK3} />
      <Text x={1134} y={332} lines={`${far.toFixed(0)} miles`} size={11} fill={INK3} anchor="end" />

      <Arrow d="M244,190 H464" both />
      <Text x={354} y={150} lines={["phone and text"]} size={13} weight={600} fill={INK} anchor="middle" />
      <Text x={354} y={212} lines={["four coverage answers,", "then “yes, it arrived”"]} anchor="middle" />

      <Arrow d="M694,165 C780,165 790,60 874,60" both />
      <Text x={690} y={44} lines="phone and fax" size={13} weight={600} fill={INK} />
      <Text x={690} y={62} lines={["a signed order that", "Medicare accepts"]} />

      <Arrow d="M694,215 C780,215 790,262 874,262" both />
      <Text x={690} y={298} lines="phone only" size={13} weight={600} fill={INK} />
      <Text x={690} y={316} lines={["four yeses and a", "delivery date"]} />

      <line x1={10} x2={1150} y1={372} y2={372} stroke={RULE} />
      <Text x={10} y={398} lines="Medicare pays only if all three line up" size={14.5} weight={600} fill={INK} />
      {[
        ["A complete written order", "Six elements, personally signed, plus a visit", "note that shows she needs the chair."],
        ["A supplier that will serve her", "Enrolled, in stock, in her area, and willing to", "accept Medicare's price."],
        ["One code from start to finish", "K0001 on the order, on the chair and on the", "claim. Any other code breaks the chain."],
      ].map(([t, ...l], i) => (
        <g key={t}>
          <Text x={10 + i * 390} y={424} lines={t} size={13} weight={600} fill={INK} />
          <Text x={10 + i * 390} y={442} lines={l} />
        </g>
      ))}
    </Canvas>
  );
}

// ── 4. Where the model sits ───────────────────────────────────────────────

const TEMPLATE = "Eleanor, Northside CarePlus Equipment will deliver your wheelchair on Friday, 8 January. Your share is $7.09 a month for 3 months, then $5.32 a month for 10 months.";
const KEEP = ["Northside CarePlus Equipment", "Friday, 8 January"];
const TRIES = [
  { value: "Good news, Eleanor! Northside CarePlus Equipment is bringing your wheelchair on Friday, 8 January. You pay $7.09 a month for 3 months, then $5.32 a month for 10 months.", label: "A fair rewording" },
  { value: "Good news, Eleanor! Northside CarePlus Equipment is bringing your wheelchair on Friday, 8 January. You pay about $7 a month for 3 months, then $5 a month for 10 months.", label: "Rounds the money" },
  { value: "Good news, Eleanor! Your supplier is bringing your wheelchair on Friday. You pay $7.09 a month for 3 months, then $5.32 a month for 10 months.", label: "Loses the date and the name" },
];

function Gate({ x, y, h }: { x: number; y: number; h: number }) {
  return (
    <g>
      <line x1={x} x2={x} y1={y} y2={y + h} stroke={INK} strokeWidth={4} />
    </g>
  );
}

export function Edges() {
  const [text, setText] = useState(TRIES[0].value);
  const check = checkWording(TEMPLATE, text, KEEP, 320);
  const row = [14, 134, 254];
  return (
    <div>
      <Canvas w={1160} h={352} label="Three model jobs at the edges, each separated from the case by a check in code.">
        <Box x={10} y={row[0]} w={200} h={84} kind="sim" title="Someone on a call" lines={["A supplier, the office,", "or Eleanor"]} />
        <Box x={10} y={row[1]} w={200} h={84} kind="sim" title="What came back" lines={["A transcript or a", "faxed page"]} />
        <Box x={10} y={row[2]} w={200} h={84} kind="sim" title="Eleanor's phone" lines={["A text message"]} />

        <Box x={440} y={row[0]} w={200} h={84} kind="model" title="Talks" lines={["Voice model, on Vapi"]} />
        <Box x={440} y={row[1]} w={200} h={84} kind="model" title="Reads" lines={["Gemini fills in a", "fixed form"]} />
        <Box x={440} y={row[2]} w={200} h={84} kind="model" title="Rewords" lines={["Gemini, from a text", "code already wrote"]} />

        <Box x={930} y={row[0]} w={220} h={324} kind="ink" title="Code" lines={[]} />
        <Text x={944} y={row[0] + 50} size={13} fill="#d6d9de" gap={1.75} lines={["the event log", "who qualifies", "whether the order passes", "what she will owe", "every deadline", "the next step", "when to ask a person"]} />
        <Text x={944} y={row[0] + 268} size={12} fill="#a9afb8" lines={["A model never sees a list", "of actions to choose from."]} />

        <Arrow d={`M926,${row[0] + 42} H646`} />
        <Arrow d={`M436,${row[0] + 42} H216`} tone="model" both />
        <Gate x={786} y={row[0] + 6} h={72} />
        <Text x={800} y={row[0] + 14} lines={["Code writes the", "task."]} size={12} />
        <Text x={800} y={row[0] + 64} lines={["Only the transcript", "comes back."]} size={12} />

        <Arrow d={`M214,${row[1] + 42} H434`} />
        <Arrow d={`M644,${row[1] + 42} H924`} tone="model" />
        <Gate x={786} y={row[1] + 6} h={72} />
        <Text x={800} y={row[1] + 14} lines={["Must fit the form.", "Unusable dates go."]} size={12} />
        <Text x={800} y={row[1] + 64} lines={["“Unknown” is never", "a yes."]} size={12} />

        <Arrow d={`M926,${row[2] + 42} H646`} />
        <Arrow d={`M436,${row[2] + 42} H216`} tone="model" />
        <Gate x={290} y={row[2] + 6} h={72} />
        <Text x={304} y={row[2] + 14} lines={["Every figure, date", "and name kept?"]} size={12} />
        <Text x={304} y={row[2] + 64} lines={["If not, code's own", "text is sent."]} size={12} />
        <Text x={660} y={row[2] + 30} lines="the finished text" size={12} />
      </Canvas>

      <div className="mt-4 border-t border-rule pt-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px]">
          <h2 className="text-[14px] font-semibold">Try to get a wrong figure past the check</h2>
          <Choices label="Model output to try" value={TRIES.some((t) => t.value === text) ? text : ""} onChange={setText} options={TRIES} />
          <span className="text-ink-3">or edit the text yourself</span>
        </div>
        <div className="mt-2 grid grid-cols-1 gap-x-8 gap-y-3 text-[13px] md:grid-cols-3">
          <div>
            <p className="text-xs font-semibold text-ink-3">Code wrote</p>
            <p className="mt-1 text-ink-2">{TEMPLATE}</p>
          </div>
          <label className="block">
            <span className="text-xs font-semibold text-model">The model returned</span>
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} className="mt-1 block w-full resize-none rounded-[3px] border border-model/50 px-2 py-1.5" />
          </label>
          <div aria-live="polite">
            <p className="text-xs font-semibold text-ink-3">Code&apos;s check, running here</p>
            <p className={`mt-1 text-[15px] font-semibold ${check.ok ? "text-ok" : "text-bad"}`}>{check.ok ? "The model's version is sent" : "Rejected. Code's own text is sent"}</p>
            <ul className="mt-1 text-ink-2">
              {check.problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── 8. What runs where ────────────────────────────────────────────────────

type Mode = "demo" | "tests" | "production";
type PortRow = { name: string; does: string } & Record<Mode, [string, Kind]>;

const PORTS: PortRow[] = [
  { name: "Phone", does: "place a call", demo: ["Script, or a live Vapi voice call", "model"], tests: ["Script", "sim"], production: ["Vapi, dialling real numbers", "plain"] },
  { name: "Reader", does: "transcript or page to fields", demo: ["Gemini", "model"], tests: ["The script's own answers", "sim"], production: ["Gemini, under a HIPAA agreement", "model"] },
  { name: "Writer", does: "word a text", demo: ["Gemini, else the fixed text", "model"], tests: ["The fixed text", "sim"], production: ["Gemini, under a HIPAA agreement", "model"] },
  { name: "Fax", does: "send pages", demo: ["Simulated; pages are real PDFs", "sim"], tests: ["Simulated", "sim"], production: ["A fax provider", "plain"] },
  { name: "SMS", does: "text Eleanor", demo: ["Simulated", "sim"], tests: ["Simulated", "sim"], production: ["An SMS provider", "plain"] },
  { name: "Clock", does: "what time is it", demo: ["Moves when you press Play", "sim"], tests: ["Jumps to the next due item", "sim"], production: ["Real time, and a scheduler", "plain"] },
];

const STORE: Record<Mode, [string, string]> = {
  demo: ["Postgres on Neon", "embedded Postgres on a laptop"],
  tests: ["Postgres in memory", "same migrations"],
  production: ["Postgres", "due work on a workflow engine"],
};

export function System() {
  const [mode, setMode] = useState<Mode>("demo");
  const built = mode !== "production";
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-3 text-[13px]">
        <Choices label="Environment" value={mode} onChange={setMode} options={[{ value: "demo", label: "This demo" }, { value: "tests", label: "The tests" }, { value: "production", label: "Production (not built)" }]} />
        <span className="text-ink-2">
          {mode === "demo" ? "What you are looking at now." : mode === "tests" ? "No network, no model, no cost. The black box in the middle is the same code." : "What would be swapped. The black box in the middle stays."}
        </span>
      </div>
      <Canvas w={1160} h={424} label="Browser, Next.js on Vercel, the engine, Postgres, and six ports to the outside world.">
        <Box x={10} y={20} w={190} h={98} faded={mode === "tests"} title="Browser" lines={["The case page. Polls while", "a live call is running."]} />
        <Box x={10} y={168} w={190} h={98} faded={mode === "tests"} title="Vapi's webhook" lines={["“That call has ended.”", "Proves itself with a", "shared secret."]} />

        <Box x={270} y={20} w={200} h={246} faded={mode === "tests"} title="Next.js on Vercel" lines={["Passcode on every page.", "", "Buttons are server actions.", "", "A finished call is always", "fetched from Vapi with our", "key. Neither the browser nor", "the webhook is trusted with", "the result."]} />

        <Box x={540} y={20} w={230} h={246} kind="ink" title="Engine" lines={["claims due work, runs it", "through a port, records", "the event", "", "then, in one transaction:"]} />
        {["reduce", "decide", "reconcile"].map((t, i) => (
          <g key={t}>
            <rect x={556} y={150 + i * 36} width={198} height={28} rx={2} fill="none" stroke="#8a909a" />
            <Text x={568} y={168 + i * 36} lines={t} size={13} weight={600} fill="#fff" />
            <Text x={742} y={168 + i * 36} lines={["pure", "pure", "by key"][i]} size={11.5} fill="#a9afb8" anchor="end" />
          </g>
        ))}

        <Box x={270} y={318} w={500} h={96} title={STORE[mode][0]} lines={[]} />
        <Text x={756} y={342} lines={STORE[mode][1]} size={12} fill={INK3} anchor="end" />
        <Text x={284} y={366} size={12} mono fill={INK2} gap={1.6} lines={["events        due_actions     cases", "calls         documents"]} />
        <Text x={556} y={366} size={12} fill={INK2} gap={1.6} lines={["The log is the truth. The state in", "cases is a copy that can be rebuilt."]} />

        <g opacity={mode === "tests" ? 0.25 : 1}>
          <Arrow d="M204,69 H264" both />
          <Arrow d="M204,217 H264" />
          <Arrow d="M474,143 H534" />
        </g>
        <Arrow d="M655,270 V312" both />

        <Text x={850} y={14} lines="Six ports to the outside world" size={12} weight={600} fill={INK3} />
        {PORTS.map((p, i) => {
          const [who, kind] = p[mode];
          const y = 26 + i * 66;
          return (
            <g key={p.name}>
              <path d={`M774,143 C815,143 805,${y + 27} 844,${y + 27}`} fill="none" stroke={kind === "model" ? MODEL : INK3} strokeWidth={1.4} />
              <rect x={846} y={y} width={304} height={54} rx={3} fill={kind === "model" ? "#fdf5ea" : "#fff"} stroke={kind === "model" ? MODEL : kind === "sim" ? INK3 : INK} strokeWidth={1.5} strokeDasharray={kind === "sim" ? "5 4" : undefined} />
              <Text x={860} y={y + 22} lines={p.name} size={13.5} weight={600} fill={INK} />
              <Text x={1138} y={y + 22} lines={p.does} size={11.5} fill={INK3} anchor="end" />
              <Text x={860} y={y + 41} lines={who} size={12.5} fill={kind === "model" ? MODEL : INK2} />
            </g>
          );
        })}
      </Canvas>
      <p className="mt-2 text-xs text-ink-3">
        <span className="text-model">Amber</span>: a model. Dashed: simulated. {!built && "Solid black on the right: a real service that is not connected yet."}
      </p>
    </div>
  );
}
