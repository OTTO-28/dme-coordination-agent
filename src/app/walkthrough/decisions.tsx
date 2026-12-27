"use client";
/** The choices that shaped the system, one fork at a time: the road taken, the road not taken, and the price. */
import { useState } from "react";
import { POLICY } from "@/core/policy";
import { useBeat } from "./beat";
import { Arrow, Canvas, INK, INK2, INK3, Text } from "./svg";

interface Fork {
  q: string;
  took: string[];
  left: string[];
  why: string;
  price: string;
  change: string;
}

export const FORKS: Fork[] = [
  {
    q: "Who decides the next step?",
    took: ["Plain code", "A pure function of state and time"],
    left: ["A model in a loop", "It picks its own next action"],
    why: "A case runs for a week or two across fourteen parties. Every step has to be explainable, repeatable and testable, and a model's mistake must stay inside one reading.",
    price: "It cannot improvise. A situation nobody wrote a rule for goes to a person.",
    change: "If the escalations turn out to be varied, a model could draft options for the person. It would still not act.",
  },
  {
    q: "What is the record of the case?",
    took: ["A log of events", "State is worked out from it"],
    left: ["A row with a status", "Updated in place"],
    why: "When Medicare or a family asks what happened, the log is the answer. It also gives replay, and this page.",
    price: "Changing the reducer changes how old cases replay, so rules need versions once there are real cases.",
    change: "Nothing likely. This is the part to keep.",
  },
  {
    q: "How is work scheduled?",
    took: ["State the full list wanted", "The engine makes the table match"],
    left: ["Step-by-step workflow", "Sleep, wake, continue"],
    why: "Cancelling is just not asking for it any more. A duplicate has the same key, so it is not added twice.",
    price: "Keys have to be designed with care. A bad key means a missed call or a repeated one.",
    change: "Nothing about the policy. Only what holds the table underneath it.",
  },
  {
    q: "What holds the queue?",
    took: ["A Postgres table", "Claimed one row at a time"],
    left: ["Temporal or a queue", "Built for this at scale"],
    why: "One case, one database, every row can be looked at. Nothing extra to run or explain.",
    price: "Retries, timeouts and picking up after a crash are our own code.",
    change: "Many cases at once. Then the table becomes a workflow engine and the policy stays.",
  },
  {
    q: "How do we reach suppliers?",
    took: ["A voice agent on the phone", "It says it is an AI, and recorded"],
    left: ["Websites and portals", "Or a richer directory"],
    why: "The directory is a name, a number and an address. There is no API and no portal for an outside advocate.",
    price: "Calls are slow and cost money, and nothing here has yet met a phone tree or hold music.",
    change: "A supplier that answers often would be worth a direct connection.",
  },
  {
    q: "How do we get the written order?",
    took: ["Call, then fax a filled-in form", "To a named person"],
    left: ["The office's own system", "By API or browser robot"],
    why: "Offices already sign and return faxes. The access a patient can authorise is read-only, so it cannot place an order, and a robot would need the office's login.",
    price: "Faxes get lost. That is why so much of the policy is about chasing.",
    change: "An e-signature link is the next thing to build: a second way back.",
  },
  {
    q: "Where does the signed order go first?",
    took: ["To us, to be checked", "Then to the supplier"],
    left: ["Straight to the supplier", "Fewer hands on it"],
    why: "Most improper Medicare payments for these chairs are paperwork failures. Before hand-off is the cheapest place to find one.",
    price: "We hold her medical paperwork, so we need the agreements and controls that come with it.",
    change: "If a supplier proves it checks as strictly, send it straight there.",
  },
  {
    q: "When is a supplier good enough?",
    took: ["Four explicit yeses", "K0001 exactly, and a date"],
    left: ["A reasonable impression", "Or a similar chair"],
    why: "“We take Medicare” can still leave her with the full price up front. Another chair is another code, with other rules.",
    price: "More calls, and some suppliers ruled out that might have worked.",
    change: "A doctor may choose another code. The agent may not.",
  },
  {
    q: "How many suppliers do we line up?",
    took: [`${POLICY.supplier.wanted}: one to use, one in reserve`, "Then stop calling"],
    left: ["The first yes", "Or ring all twelve"],
    why: "Suppliers say yes and go quiet. With a reserve, that costs one call instead of a new search.",
    price: "The reserve is asked for a chair it may never sell.",
    change: "With a history of who delivers, one may be enough.",
  },
  {
    q: "What does a supplier get to know?",
    took: ["A ZIP and the coverage type", "Her name only at hand-off"],
    left: ["The full case", "On every call"],
    why: "Most suppliers called are ruled out or not used. They never learn who she is.",
    price: "A supplier that wants her details first cannot be qualified by the agent.",
    change: "Nothing. This one is about privacy, not convenience.",
  },
  {
    q: "When is a person asked?",
    took: ["When a fixed limit is reached", "With a one-screen brief"],
    left: ["Whenever unsure", "Or never"],
    why: `Two missed dates get chased; the third is a person's decision. ${POLICY.patient.maxAttempts} unanswered calls to Eleanor, the same. The other work carries on meanwhile.`,
    price: "The limits are our judgement. No real case has tested them.",
    change: "Real cases. The limits are all in one file.",
  },
];

export function Decisions() {
  const [i, setI] = useState(0);
  const f = FORKS[i];
  useBeat(() => {
    if (i >= FORKS.length - 1) return false;
    setI(i + 1);
    return true;
  });

  return (
    <div className="grid grid-cols-1 gap-x-10 gap-y-6 lg:grid-cols-[17rem_1fr]">
      <ol className="text-[13px]">
        {FORKS.map((x, n) => (
          <li key={x.q} className="border-b border-rule">
            <button type="button" aria-current={n === i ? "true" : undefined} onClick={(e) => { if (e.detail) e.currentTarget.blur(); setI(n); }} className={`flex w-full gap-2 border-l-[3px] py-1.5 pl-2 text-left ${n === i ? "border-ink font-semibold" : "border-transparent text-ink-2 hover:bg-wash"}`}>
              <span className="w-5 shrink-0 font-mono text-xs leading-[1.6] text-ink-3">{n + 1}</span>
              {x.q}
            </button>
          </li>
        ))}
      </ol>
      <div aria-live="polite">
        <Canvas w={820} h={236} min={640} label={`${f.q} Chosen: ${f.took.join(", ")}. Turned down: ${f.left.join(", ")}.`}>
          <Text x={0} y={112} lines={wrap(f.q, 20)} size={19} weight={600} fill={INK} gap={1.25} />
          <Arrow d="M214,118 C300,118 300,56 392,56" width={3.5} />
          <Arrow d="M214,118 C300,118 300,186 392,186" tone="grey" />
          <rect x={402} y={12} width={410} height={88} rx={3} fill={INK} />
          <Text x={422} y={46} lines={f.took[0]} size={20} weight={600} fill="#fff" />
          <Text x={422} y={74} lines={f.took[1]} size={14} fill="#d6d9de" />
          <rect x={402} y={146} width={410} height={78} rx={3} fill="#fff" stroke={INK3} />
          <Text x={422} y={178} lines={f.left[0]} size={18} fill={INK2} />
          <Text x={422} y={204} lines={f.left[1]} size={14} fill={INK3} />
          <Text x={800} y={178} lines="turned down" size={12} fill={INK3} anchor="end" />
        </Canvas>
        <dl className="mt-5 grid grid-cols-1 gap-x-8 gap-y-4 text-[14px] md:grid-cols-3">
          {[
            ["Why", f.why],
            ["What it costs us", f.price],
            ["What would change it", f.change],
          ].map(([k, v]) => (
            <div key={k} className="border-t border-ink/30 pt-2">
              <dt className="font-semibold">{k}</dt>
              <dd className="mt-1 text-ink-2">{v}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}

function wrap(text: string, width: number): string[] {
  const lines: string[] = [""];
  for (const w of text.split(" ")) {
    if (`${lines.at(-1)} ${w}`.trim().length > width) lines.push(w);
    else lines[lines.length - 1] = `${lines.at(-1)} ${w}`.trim();
  }
  return lines;
}
