# DME back-end coordination Agent

The prototype takes one Medicare wheelchair case (Eleanor Martinez, 72, HCPCS K0001) from "the doctor said yes" to "the chair is in her home" with no care advocate doing the work. It calls suppliers, gets the doctor's signed order, checks it, hands off, keeps her informed, and asks a person only when it has run out of things it can do itself.

Demo: https://dme-coordination-agent.vercel.app (passcode sent separately). It has three pages: **The case** (run any failure mode and watch), **Walkthrough** (the system in twelve pictures, with the Medicare rules and sample faxes) and **How it works** (the loop, where the model sits, the design decisions). The README says how to run it locally.

## Sequencing: what I built, and how I decided

The hard part of this job is not making a call. It is knowing what to do when something does not happen: the fax that never arrives, the supplier that stops answering. So I built in this order.

1. **The decision core, with no model and no phone.** An event log, a pure reducer that applies the rules, and a pure policy that says what work should be pending. Every failure mode in the brief became a test against a scripted outside world before anything else existed.
2. **Reading.** Gemini turns transcripts and faxed pages into fixed fields; code judges them. I measured it before trusting it.
3. **Voice.** A Vapi voice agent behind the same telephone interface the scripted world uses. The other side can be an AI persona or a person in a browser.
4. **Legibility.** The case page and the "How it works" page, because a reviewer has to be able to see who decided what.
5. **Hardening.** An independent code review, randomised-world tests, a hard-case reading set, and deployment.

## Technology and architecture

TypeScript, Next.js, Postgres (Neon when deployed, an embedded Postgres locally), Vercel. Gemini (`gemini-3.5-flash-lite`) reads. Vapi runs the voice agent.

- **Plain code decides every next step.** A language model does three things only: talks on a call (its task is written by code), reads a transcript or page into a schema where "unknown" is a valid answer, and rewords a text to the patient (code then checks every number, date and name survived). Its output becomes an event only after validation.
- **Event log plus desired state.** Events are append-only; state is a fold of the log. The policy returns the full set of wanted work, each item with a stable key; the engine reconciles that against a work table. A key is added at most once, so a duplicate webhook or a second look at the case adds nothing. A step cut off by a crash does run again, so voice calls carry an idempotency key; a real fax or SMS provider would need one too.
- **Everything external is behind an interface** (phone, fax, SMS, reader, writer, clock), each with a simulated version. The engine cannot tell a scripted supplier from a live call.
- **Domain rules are real.** The six order elements (42 CFR 410.38), the coverage criteria in LCD L33788, K0001's 250 lb limit, assignment, and the 2026/2027 Chicago fee schedule are implemented from sources in `docs/research/`.

Why phone and fax: the brief gives a name, a number and an address for each supplier, and an outside advocate has no account on any supplier or EHR system. Patient-authorised EHR access is read-only, so it cannot place an order. Offices and suppliers exchange orders by fax and phone today. The signed order comes to us first so it can be checked: most improper Medicare payments for manual wheelchairs are documentation failures.

**Evidence.** 110 tests, no network. They include every failure mode, and 24 random worlds on each run that check eight invariants (never stalls silently, no patient name on a qualifying call, no paperwork to a supplier until it passes, calls only in office hours); a 200-world soak passed. Reading: 99.7% of 650 fields correct on 73 scenario transcripts and pages, no false yes. That set is easy, because a script wrote it. So I added 16 hand-written hard transcripts (hedges, corrections, a substitute offered as a favour). The first run found one false yes: "we take Medicare" was read as accepting assignment. I fixed the reader's definition and the agent's follow-up question, and the set now passes. It is a regression set now, not a clean measurement.

## What is simulated

The twelve suppliers, the doctor's office and the patient; the phone network (calls are web audio, no real number is dialled); fax and SMS transport; time; consent and HIPAA authorisation, assumed captured at intake. The orchestrator, the rules, the Gemini reading (pages are read as images) and the agent's side of voice calls are real.

## The cut list

- **Real telephony.** No dialled numbers, phone trees, hold music or voicemail detection. This is the largest gap between the demo and the job.
- **Real fax and SMS providers.** One adapter each; not built.
- **An e-signature link for the doctor**, and a status page for the patient. Planned, researched, not built.
- **EHR integration and browser automation.** Left out on purpose, for the access reasons above.
- **Sign-in, more than one case, a work queue for the people who answer escalations.** The demo has one shared passcode.
- **Acting on a person's answer.** "Try again" resumes the automation; any other answer only hands that track over.
- **A wall-clock scheduler.** The demo runs on a simulated clock that the viewer moves.
- **Scale hardening.** One global clock and one mock-world record; fine for one case and one viewer.
- **Anything beyond K0001 on Original Medicare**: other codes, prior authorisation, Medicare Advantage.

## What's next

**With one more day:** dial one real number end to end (a US line, voicemail detection, one cooperative supplier), because voice realism is the biggest unknown. Then the e-signature link, which gives the order a second way back when a fax is lost. Then re-measure reading on recorded voice transcripts instead of scripts.

**With two weeks:** many cases at once on a durable workflow engine, with sign-in and an escalation queue. Memory across cases: which suppliers answer, qualify and deliver, so the next search starts with the good ones. Real fax and SMS. PHI controls: vendor agreements, retention, an audit export from the event log. Reading and voice evaluations on labelled production calls, run on every prompt change. Then wider coverage (other equipment, Medicare Advantage).

That order follows risk: first prove the system can talk to the real world, then make it safe to run for many patients, then widen what it covers.
