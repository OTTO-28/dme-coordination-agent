# DME coordination agent

Works one Medicare wheelchair case (Eleanor Martinez, HCPCS K0001) with no care advocate in the loop: it calls suppliers, gets the doctor's signed order, hands off to a supplier, keeps the patient informed, and asks a human only when it must.

Plain code decides every next step. Language models sit only at the edges:

- **Gemini reads.** Call transcripts and faxed pages (as PDFs, so it is real vision) become fixed, schema-checked fields. "unknown" is a valid answer and never counts as a yes. Code then applies the rules: whether a supplier qualifies, whether an order passes Medicare's checks.
- **Gemini words patient texts**, but code writes the facts first and checks that every figure, date, phone number and name survived. If not, the fixed template is sent.
- **A Vapi voice agent talks** on calls. Its task for each call is written by code from the policy's brief; it never decides what happens after the call.

The case page shows which is which: every activity entry is marked *Code decided*, *Code acted*, *AI read*, *Outside world* or *Human*, and each AI reading is followed by the decision code made from it.

Deployed demo: https://dme-coordination-agent.vercel.app (it asks for a passcode: any user name, the passcode as password). The write-up is `docs/writeup.md`.

All data is synthetic. Everything outside the system (suppliers, the doctor's office, the patient) is simulated, on a clock you control. Any party can instead be played by an AI voice on a real Vapi call, or by you in the browser.

## Run it locally

Needs Node 22+ and pnpm.

```sh
pnpm install
cp .env.example .env.local   # all values optional for the simulated demo
pnpm dev                     # http://localhost:3000
```

With `DATABASE_URL` empty the app uses an embedded Postgres (PGlite) stored in `.data/pglite`, migrated automatically. Delete that folder to start from nothing. PGlite allows one process at a time: stop `pnpm dev` before running the scripts below against it.

To use a real Postgres (Neon, or `docker run -e POSTGRES_PASSWORD=dme -p 5432:5432 postgres:16`), set `DATABASE_URL` in `.env.local` and run `pnpm db:migrate` once.

## Drive the demo

The app has three tabs. **The case** is the running system. **Walkthrough** is twelve steps for presenting it, including the Medicare rules and sample faxes (arrow keys change step, space shows the next thing); it plays recorded runs through the real reducer and policy in the browser, as a moving picture (who is calling whom, what is being faxed) or as a timeline. **How it works** explains the loop, where the model sits, what happens in each failure mode, and the design decisions.

The controls in the dashed box at the top right drive the simulated world, not the system:

1. **Scenario.** Each one makes the outside world misbehave in one way taken from the brief, and says what should happen. Starting one discards the current case.
2. **The case clock.** Nothing happens until you move it. **Play** runs one scheduled step at a time so you can watch; **Step** runs just the next one; **+1 h** and **+1 day** move time; **To end** runs everything.
3. **Phones** (only when Vapi is configured): who answers each party. See below.

Reading the page, top to bottom:

- The header says what the case is doing now and what comes next. The five steps under it show progress; the first three run side by side.
- If the system has stopped to ask a person, the question is next, with what it already tried and the answers to choose from. **Try again** resumes the automation; any other answer hands that part to a person.
- Left: suppliers (who was called, what they said, why each was ruled out), the doctor's order (the six required elements and the coverage criteria, as checked), hand-off and delivery, what is scheduled next, what Eleanor told us and what she will owe, promises made to us, and the texts she was sent.
- Right: the activity feed. Each entry is marked by who produced it: *Code decided*, *Code acted*, *AI read*, *Outside world*, *Human*. Click a marker to filter. Amber is the only place a language model touches the case. Every entry opens to its evidence: what the agent was told, the transcript, the faxed page, the fields the model returned.

From the terminal, `pnpm demo:play <scenario>` plays a scenario to the end on the app's database and prints the event log.

### Real voice calls

With the Vapi keys and `VAPI_ASSISTANT_ID` set, **Phones** lets you choose for any party:

- **Script**: the scripted persona answers instantly (the default).
- **AI voice**: our agent makes a real Vapi voice call to an AI persona. The persona is briefed from what the scripted world decided, so the rest of the case stays consistent. One to two minutes and a few cents per call. The recording and transcript appear in the activity feed, with an automatic check that the agent said it is an AI and that the call is recorded.
- **Me**: the call rings at the top of the page. Answer, allow the microphone, and play the part (say hello first). The band shows what the agent was told for this call. What you say changes the case.

The case clock waits while a real call is in progress; **Play** carries on when it ends. A call that never finishes is abandoned after a few minutes so the case cannot lock.

`pnpm vapi:setup` configures the saved coordinator assistant (prompt, voice, transcriber, limits). It updates `VAPI_ASSISTANT_ID` in place, or creates the assistant if the variable is empty. With `PUBLIC_URL` set it also points Vapi's end-of-call webhook at the deployed app.

## Tests

```sh
pnpm test        # 110 tests, about 40 s, no network
pnpm typecheck
pnpm lint
```

Tests run the real reducer, policy and engine on an in-memory Postgres with the real migrations. Reading is scripted and Vapi is a fake, so they are exact, fast and free.

- `tests/scenarios.test.ts`: every failure mode in the brief, what a person's "try again" does, and values a reader might return that code must refuse to act on.
- `tests/invariants.test.ts`: random worlds. Each run builds a world from a seed, plays the case to the end, and checks eight rules the design depends on (the case never stops silently, no patient name on a qualifying call, no paperwork to a supplier until it passes, calls only in office hours, and so on). `FUZZ_RUNS=300 pnpm test tests/invariants.test.ts` for a longer soak.
- `tests/walkthrough.test.ts`: re-records the runs and faxes the walkthrough shows and fails if they differ. After a deliberate change in behaviour, run `pnpm walkthrough:record` and check the page's text still holds.
- `tests/vapi.test.ts`, `tests/gemini.test.ts`, `tests/controls.test.ts`, `tests/rules.test.ts`, `tests/wording.test.ts`, `tests/proxy.test.ts`: the adapters, the demo controls, the Medicare rules, the text-message guard, the passcode gate.

### How well does the model read?

```sh
pnpm eval                                   # every scenario's transcripts and pages
pnpm eval --hard                            # 16 hand-written hard transcripts
pnpm eval gemini-3.5-flash-lite gemini-helium
```

`pnpm eval` plays every scenario, collects each distinct transcript and faxed page with what the simulated party really meant, runs them through Gemini, and reports field accuracy, "false yes" errors (the dangerous direction), and whether code reaches the same decision from the model's fields as from the truth.

`pnpm eval --hard` runs transcripts written to be misread: hedges, answers to a different question, self-corrections, a substitute code offered as a favour, relative dates (`scripts/hard-cases.ts`). Results are saved in `docs/eval/`. Each full run makes about 75 requests; the free Gemini tier allows 500 a day for this model, shared with the app.

## Deploy

Vercel and Neon.

1. Create the Vercel project (`vercel link`) and add a Neon database from the Vercel Marketplace (`vercel integration add neon`). That sets `DATABASE_URL`.
2. Set the other variables from the table below, including `DEMO_PASSCODE`. The page's buttons spend Vapi and Gemini credit, so do not deploy without it.
3. `vercel deploy --prod`. The build runs `pnpm db:migrate` first (`vercel.json`).
4. Set `PUBLIC_URL` to the deployed address, locally and on Vercel, and run `pnpm vapi:setup` so Vapi's end-of-call webhook points at it.
5. Check `/api/health`: it reports which database the server is on.

The deployed demo is one shared case on one simulated clock. Two people driving it at once will see each other's changes.

## Layout

```
src/core/     pure domain: state, events, rules, the policy. No I/O, no clock, no LLM.
src/engine/   the only code with side effects, through ports (telephony, fax, SMS, extractor, writer)
src/adapters/ Gemini (reader, writer) and Vapi (telephony, prompts, sync, browser token)
src/sim/      MOCK world: scripted suppliers, doctor's office and patient, the faxed pages, AI persona briefs
src/server/   engine wiring, demo controls, the page's read model
src/ui/       plain-language text for events and actions, and the case summary
src/app/      the Next.js app: the case page, the walkthrough, the "How it works" page, Server Actions, routes
src/proxy.ts  the optional passcode gate
scripts/      migrate, play a scenario, eval the reader, configure Vapi
docs/         the write-up (also as a PDF), research with sources, eval results
```

## Environment

| Variable | Needed for |
|---|---|
| `DATABASE_URL` | Real Postgres. Empty means embedded PGlite. |
| `GEMINI_API_KEY` | Gemini reads transcripts and documents and words patient texts. Without it, reading is scripted. |
| `GEMINI_MODEL`, `GEMINI_WRITER_MODEL` | Optional. Default `gemini-3.5-flash-lite`. |
| `LLM_MODE` | Optional. `scripted` skips the LLM even with a key: instant, exact replays. |
| `VAPI_PRIVATE_KEY`, `VAPI_ASSISTANT_ID` | Real voice calls. Server only. Browser calls get a 15-minute token, signed by the server, that can only start calls to this assistant. |
| `VAPI_WEBHOOK_SECRET`, `PUBLIC_URL` | Vapi's end-of-call webhook on a deployed app. Locally, finished calls are picked up by polling. |
| `NEXT_PUBLIC_VAPI_PUBLIC_KEY` | Not used: browser calls use the short-lived token instead. |
| `DEMO_PASSCODE` | Optional. When set, the whole app asks for it (HTTP Basic, any user name). Set it on any public deployment. |
