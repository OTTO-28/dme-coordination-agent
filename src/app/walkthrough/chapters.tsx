"use client";
/** The walkthrough's twelve steps, in the order to tell them. */
import type { ReactNode } from "react";
import { Decisions } from "./decisions";
import { Machine } from "./failures";
import { Faxes } from "./faxes";
import { Judge } from "./judge";
import { Loop } from "./loop";
import { Medicare } from "./medicare";
import { Edges, Job, System } from "./pictures";
import { Proof } from "./proof";
import { RunPlayer } from "./run-player";

export interface Chapter {
  id: string;
  tab: string;
  title: string;
  say: string;
  visual: ReactNode;
  /** The one point to leave behind, and where it lives in the repository. */
  point: string;
  code: string;
}

export const CHAPTERS: Chapter[] = [
  {
    id: "job",
    tab: "The job",
    title: "Get three separate parties to finish one order",
    say: "Each step is easy. The work is in noticing what did not happen: the fax nobody got, the supplier who stopped answering. A care advocate does that today by chasing.",
    visual: <Job />,
    point: "Making the calls is the small part. The system is built around knowing what is still owed, by whom, and by when.",
    code: "docs/research/medicare-k0001.md",
  },
  {
    id: "medicare",
    tab: "Medicare rules",
    title: "The Medicare rules, in five numbers: 6, 5, 4, 13, 1",
    say: "Six things on the order, five in the note, four yeses from a supplier, thirteen months, one code. Click a number for the reason behind it.",
    visual: <Medicare />,
    point: "A model reads the pages and the calls. These rules are code, so each one can be tested and pointed to.",
    code: "src/core/rules, docs/research/medicare-k0001.md",
  },
  {
    id: "faxes",
    tab: "The faxes",
    title: "Six faxes: what is asked for, what comes back, what goes on",
    say: "Taken from recorded test runs, with a simulated doctor's office. The numbers on the paper are the same six and five as on the last step.",
    visual: <Faxes />,
    point: "Every page is checked by code before the next party sees it.",
    code: "src/core/packets.ts, src/sim/render.ts, src/core/rules/order.ts",
  },
  {
    id: "case",
    tab: "One case",
    title: "One case, from the doctor's yes to the delivered chair",
    say: "A recorded test run, with the script's own answers standing in for the model. Press Play, or click anywhere on the chart. Three things start at once on Monday; the hand-off waits for all three.",
    visual: <RunPlayer choices={[{ name: "baseline", label: "Baseline", watch: "Green calls qualified, red ones were ruled out. The search stops as soon as two suppliers qualify." }]} />,
    point: "Eight days, nine suppliers called, and nobody on our side had to do anything.",
    code: "src/sim/scenarios.ts, src/walkthrough/runs.json",
  },
  {
    id: "loop",
    tab: "The loop",
    title: "Every change goes through the same five steps",
    say: "Pick an event from the recorded case and follow it round. Steps 1 to 4 are one database transaction.",
    visual: <Loop />,
    point: "Reduce and decide have no clock, no network and no model in them. That is why this page can run them in your browser.",
    code: "src/core/reduce.ts, src/core/decide.ts, src/engine/engine.ts",
  },
  {
    id: "model",
    tab: "The model",
    title: "The model talks, reads and rewords. Code decides.",
    say: "Three jobs, all at the edge, each with a check between it and the case. The black bars are those checks.",
    visual: <Edges />,
    point: "If a model is wrong, one field is wrong. It cannot choose an action, change a figure or skip a step.",
    code: "src/core/facts.ts, src/core/rules/wording.ts, src/adapters",
  },
  {
    id: "rules",
    tab: "Words to decisions",
    title: "How words become a decision",
    say: "The model fills in the middle column. The right-hand column is the real rule, running here on whatever the middle says. Change it and see.",
    visual: <Judge />,
    point: "“Unknown” is a proper answer. It leads to another question, never to a guess.",
    code: "src/core/rules/suppliers.ts, src/core/rules/order.ts",
  },
  {
    id: "silence",
    tab: "When it goes wrong",
    title: "Five ways a case goes wrong, and how code notices",
    say: "These are the five failures in the brief. Every date someone gives is kept as a promise with a due time, so silence becomes an event like any other.",
    visual: (
      <RunPlayer
        choices={[
          { name: "requestFallsInAHole", label: "The request falls in a hole", start: 34, watch: "Maria promised Wednesday. At 9:00 on Thursday code calls, hears “we never got it”, and faxes it again to her by name." },
          { name: "supplierGoesSilent", label: "A supplier goes silent", start: 44, watch: "Eleanor says the chair never came. The supplier does not answer two calls, so the order moves to the one in reserve." },
          { name: "orderWrongCode", label: "The order is wrong", start: 34, watch: "The order comes back for the wrong code. The office gets the exact correction, and the supplier never sees the bad page." },
          { name: "patientGoesQuiet", label: "Eleanor goes quiet", start: 16, watch: "Three calls go unanswered, with a text in between, so a person is asked. The doctor's order still gets signed meanwhile." },
          { name: "noSupplierCanServe", label: "Nobody can serve her", start: 24, watch: "All twelve are called and none can help. The person who is asked gets every supplier's reason, not just “failed”." },
        ]}
      />
    ),
    point: "Three of the five end in a delivery with nobody involved. The other two stop at one clear question for a person.",
    code: "src/core/decide.ts, src/core/policy.ts",
  },
  {
    id: "machine",
    tab: "When software fails",
    title: "When the software itself fails",
    say: "The outside world is one half of the problem. Webhooks repeat, servers die and models time out. Step through what happens.",
    visual: <Machine />,
    point: "Being called twice is normal. The design makes the second time harmless.",
    code: "src/engine/engine.ts (completeCall, reclaim, isStalled)",
  },
  {
    id: "system",
    tab: "The system",
    title: "What runs where",
    say: "Everything outside is behind one of six ports. Switch between the demo, the tests and production, and watch what changes.",
    visual: <System />,
    point: "The engine cannot tell a scripted supplier from a live phone call. That is how the same code is both tested and shown.",
    code: "src/engine/ports.ts, src/server/engine.ts, src/engine/schema.ts",
  },
  {
    id: "decisions",
    tab: "The decisions",
    title: "Eleven decisions, and what each one costs",
    say: "Every one of these had a reasonable alternative. The price is listed because there always is one.",
    visual: <Decisions />,
    point: "All seventeen decisions are listed under How it works.",
    code: "docs/writeup.md, docs/research",
  },
  {
    id: "proof",
    tab: "Proof and gaps",
    title: "What shows it works, and what is still missing",
    say: "The rules are well tested. The voices are not: every call so far was with a script, an AI or a person playing a part.",
    visual: <Proof />,
    point: "The next day of work goes to the biggest unknown, which is one real phone call.",
    code: "tests/, scripts/eval.ts, docs/eval",
  },
];
