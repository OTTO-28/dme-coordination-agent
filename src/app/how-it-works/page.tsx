/**
 * How the system works, on one page, for walking a reviewer through the
 * design: the loop, where the model sits, what happens when things go wrong,
 * and the decisions behind it. Numbers come from the policy and the eval
 * results, so this page cannot drift from the code.
 */
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { POLICY } from "@/core/policy";
import evalResult from "../../../docs/eval/gemini-3.5-flash-lite.json";
import { Footer, TopBar } from "../_components/chrome";
import { Mock, Section } from "../_components/ui";

export const metadata: Metadata = { title: "How it works · DME coordination agent" };

const P = POLICY;
const E = evalResult.summary;

/** One box in the loop diagram. Amber marks the only places a language model runs. */
function Box({ n, title, children, model = false }: { n: number; title: string; children: ReactNode; model?: boolean }) {
  return (
    <li className={`relative flex-1 border-t-[3px] pt-2 ${model ? "border-model" : "border-ink"}`}>
      <p className="font-mono text-xs text-ink-3">{n}</p>
      <h3 className="font-semibold">{title}</h3>
      <p className="mt-0.5 text-xs text-ink-2">{children}</p>
    </li>
  );
}

function Table({ head, rows, widths }: { head: string[]; rows: ReactNode[][]; widths?: string[] }) {
  return (
    <div className="-mx-2 overflow-x-auto">
      <table className="w-full">
        <thead>
          <tr className="border-b border-ink/20">
            {head.map((h, i) => (
              <th key={h} className={`px-2 py-1.5 text-left text-xs font-medium text-ink-3 ${widths?.[i] ?? ""}`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-rule align-top">
              {r.map((c, j) => (
                <td key={j} className={`px-2 py-2 ${j === 0 ? "font-medium" : "text-ink-2"}`}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const M = ({ children }: { children: ReactNode }) => <span className="font-semibold text-model">{children}</span>;
const C = ({ children }: { children: ReactNode }) => <code className="font-mono text-[12px]">{children}</code>;

export default function HowItWorks() {
  return (
    <div className="min-h-screen">
      <TopBar at="how" />
      <main className="mx-auto max-w-[1100px] space-y-10 px-6 pb-6 pt-8">
        <header>
          <h1 className="text-[26px] font-semibold leading-tight tracking-tight">How it works</h1>
          <p className="mt-2 max-w-[78ch] text-[15px] leading-relaxed text-ink-2">
            The system takes one Medicare wheelchair case from &ldquo;the doctor said yes&rdquo; to &ldquo;the chair is in her home&rdquo; with no care advocate doing the work. Plain code decides
            every next step. A language model is used in three narrow places, marked <M>amber</M> on this page and in the activity feed, and its output never takes effect until code has checked
            it.
          </p>
        </header>

        <Section title="1. The loop">
          <p className="mb-4 max-w-[78ch] text-ink-2">Everything the system does is one turn of this loop. There is no other path by which the case changes.</p>
          <ol className="flex flex-col gap-x-4 gap-y-4 md:flex-row">
            <Box n={1} title="Something happens">
              A call ends, a fax arrives, a timer falls due, a person answers. It is appended to the case&apos;s event log. Events are never edited.
            </Box>
            <Box n={2} title="Reduce">
              A pure function folds the event into the case state and applies the rules: does this supplier qualify, does this order pass. Replaying the log rebuilds the state exactly.
            </Box>
            <Box n={3} title="Decide">
              A pure function of state and time returns the complete list of work that should be pending. Each item has a stable key, such as <C>call/pcp/2/nudge_order</C>.
            </Box>
            <Box n={4} title="Reconcile">
              The list is compared with the work table in Postgres: new keys are added, unwanted ones cancelled. A key is added at most once, so asking again never repeats a finished call.
            </Box>
            <Box n={5} title="Act, through a port" model>
              Due work runs through an interface: phone, fax, SMS, <M>reader</M>, <M>writer</M>. The result comes back as a new event, and the loop turns again.
            </Box>
          </ol>
          <p className="mt-4 max-w-[78ch] text-xs text-ink-3">
            Steps 2 and 3 have no I/O, no clock and no model, so every failure mode in the brief is a fast, exact test. Steps 1 to 4 happen in one database transaction under a row lock on the
            case, so a webhook and a timer cannot interleave.
          </p>
        </Section>

        <Section title="2. Where the model sits, and where it does not">
          <Table
            head={["Job", "Who does it", "What keeps it safe"]}
            widths={["w-[26%]", "w-[26%]", ""]}
            rows={[
              [
                "Talk on a phone call",
                <M key="a">Voice model (Vapi)</M>,
                "Code writes the task for each call from the case state. The agent cannot schedule, promise or decide anything: after the call, only its transcript is used.",
              ],
              [
                "Turn a transcript or a faxed page into facts",
                <M key="b">Reader model (Gemini)</M>,
                <>
                  It may only fill a fixed schema. &ldquo;Unknown&rdquo; is a valid answer and never counts as a yes. The result is validated before it becomes an event. A date or number code
                  cannot use is treated as not stated.
                </>,
              ],
              [
                "Word a text message to the patient",
                <M key="c">Writer model (Gemini)</M>,
                "Code writes the message first. The model may reword it; code then checks every number, date and name survived and nothing was added, or sends the original.",
              ],
              ["Choose the next step", "Code", "The policy is a pure function. The model never sees a menu of actions."],
              ["Qualify or rule out a supplier", "Code", "Four explicit yeses and a delivery time. Any other billing code offered is a disqualification."],
              ["Accept or reject the doctor's paperwork", "Code", "Six required order elements and five coverage criteria, checked before any supplier sees it."],
              ["Work out what the patient will owe", "Code", "Arithmetic on the published Medicare fee schedule for Chicago."],
              ["Keep deadlines and notice broken promises", "Code", "Every date someone gives is recorded with a due time and checked when it falls due."],
              ["Decide to stop and ask a person", "Code", "Fixed limits per track. The brief the person reads is built from recorded facts, not generated."],
            ]}
          />
          <p className="mt-3 max-w-[78ch] text-xs text-ink-3">
            Measured, not assumed: {E.items} transcripts and faxed pages from the scenarios were read by {E.model} and compared with what the simulated party meant. {E.fieldAccuracy} of{" "}
            {E.fieldsChecked} fields matched, with {E.falseYes} false yeses, and code reached the same decision in {E.decisionAgreement.replace(".0%", "%")} of {E.decisionsChecked} cases. Median
            read time {(E.medianMs / 1000).toFixed(1)} s. The limits of this measurement are in the write-up.
          </p>
        </Section>

        <Section title="3. The case, step by step">
          <ol className="grid grid-cols-1 gap-x-4 gap-y-4 md:grid-cols-5">
            <li className="md:col-span-3">
              <div className="grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-3">
                {[
                  ["Brief the patient", "One call: what will happen, and four questions that decide coverage (weight, help at home, room at home, deductible)."],
                  ["Find a supplier", `Call the nearest first, up to ${P.supplier.maxConcurrentCalls} at a time, until ${P.supplier.wanted} qualify: a primary and a backup. Only her ZIP and coverage type are shared.`],
                  ["Get the doctor's order", "Call the office, fax a pre-filled order to a named person, record the date they promise, then read and check what comes back."],
                ].map(([t, d]) => (
                  <div key={t} className="border-t-[3px] border-ink pt-2">
                    <h3 className="font-semibold">{t}</h3>
                    <p className="mt-0.5 text-xs text-ink-2">{d}</p>
                  </div>
                ))}
              </div>
              <p className="mt-2 text-xs text-ink-3">These three run side by side.</p>
            </li>
            <li className="border-t-[3px] border-ink pt-2">
              <h3 className="font-semibold">Hand off</h3>
              <p className="mt-0.5 text-xs text-ink-2">Only when all three are done: fax the checked order to the primary, confirm they have it and will bill K0001, get a delivery date.</p>
            </li>
            <li className="border-t-[3px] border-ink pt-2">
              <h3 className="font-semibold">Confirm delivery</h3>
              <p className="mt-0.5 text-xs text-ink-2">The morning after the promised day, ask the patient. Close the case only on her yes, or the supplier&apos;s when chased.</p>
            </li>
          </ol>
        </Section>

        <Section title="4. When things go wrong">
          <p className="mb-3 max-w-[78ch] text-ink-2">
            The five failure modes in the brief. Each is a scenario you can run from the case page and a test in the repository. A person is asked only when the system has used up what it can
            do on its own, and the other tracks keep running while it waits.
          </p>
          <Table
            head={["Failure", "How it is noticed", "What the system does", "When a person is asked"]}
            widths={["w-[17%]", "w-[24%]", "w-[34%]", ""]}
            rows={[
              [
                "A supplier says yes, then goes silent",
                "The delivery date is a recorded promise. The morning after, the patient is asked whether it came.",
                `Chases the supplier up to ${P.handoff.maxChaseAttempts} times, accepts ${P.handoff.maxReschedules} new date, then drops them and hands the order to the backup. The patient is told.`,
                "Only if no qualified supplier is left.",
              ],
              [
                "The supplier cannot actually serve her",
                "Qualifying needs an explicit yes to four questions. K0001 is confirmed again at hand-off.",
                "Rules the supplier out with the reason recorded. A supplier that proposes another billing code is dropped, never negotiated with.",
                "When the whole directory is exhausted, with every supplier's reason listed.",
              ],
              [
                "The request falls in a hole",
                "The office's return date is a recorded promise. Nothing received by then means it is broken.",
                `Calls to ask, re-faxes to a named person, and after ${P.pcp.patientLeverAfterNudges} misses texts the patient to call her doctor herself.`,
                `After more than ${P.pcp.maxNudges} missed dates, or ${P.pcp.maxUnansweredCalls} calls in a row that reach nobody.`,
              ],
              [
                "The order is wrong",
                "Every page is read and checked against Medicare's six order elements and five coverage criteria.",
                "Sends the office the exact defects and calls to explain. The supplier never sees a bad order.",
                `After ${P.pcp.maxCorrections} correction rounds still fail.`,
              ],
              [
                "The patient goes quiet",
                "Unanswered calls are counted.",
                `Texts her, tries ${P.patient.maxAttempts} times in business hours. Supplier and order work carry on.`,
                `After ${P.patient.maxAttempts} unanswered calls. Also at once if she says she is over 250 lb, because K0001 would be the wrong code.`,
              ],
            ]}
          />
          <p className="mt-3 max-w-[78ch] text-xs text-ink-3">
            A last safety net: an open case with nothing scheduled, no call in progress and nobody asked is itself treated as a failure and raised to a person. The case cannot stop silently.
          </p>
        </Section>

        <Section title="5. Design decisions">
          <Table
            head={["Decision", "What we chose", "Why", "What we turned down"]}
            widths={["w-[15%]", "w-[27%]", "w-[33%]", ""]}
            rows={[
              [
                "Who decides",
                "A deterministic policy in code. Models only talk, read and reword.",
                "Every step can be explained, replayed and tested. A model's mistake stays inside one reading and cannot compound across a two-week case.",
                "An LLM agent loop that picks its own next action.",
              ],
              [
                "State",
                "An append-only event log. State is a fold of the log.",
                "In a regulated setting the audit trail is the product. Replaying the log is also how the page shows what code concluded from each event.",
                "Mutable case rows with a status column.",
              ],
              [
                "Scheduling",
                "The policy returns the full set of wanted work, keyed; the engine reconciles.",
                "A repeated webhook or a second look at the case adds nothing, because the key is already there. A step cut off by a crash does run again, so voice calls carry their own idempotency key. Cancelling work is just no longer wanting it.",
                "Imperative workflow code that sleeps and resumes.",
              ],
              [
                "Durability",
                "Two Postgres tables: events and due work.",
                "Enough for one case, and every row is inspectable. In production this becomes a durable workflow engine; the ports stay the same.",
                "Temporal or a queue, for a prototype.",
              ],
              [
                "Suppliers",
                "Phone calls by a voice agent.",
                "The brief gives a name, a phone number and an address, and no supplier offers an API or portal to an outside advocate. The phone is the only door.",
                "Scraping supplier sites; inventing richer directory data.",
              ],
              [
                "Doctor's office",
                "A call, then a pre-filled order by fax to a named person.",
                "Offices exchange orders by fax and phone. Patient-authorised EHR access is read-only, so it cannot place an order, and driving the office's EHR with a bot needs credentials an advocate should not hold.",
                "EHR integration; browser automation.",
              ],
              [
                "Order route",
                "The signed order comes to us first, then to the supplier.",
                "Most improper Medicare payments for manual wheelchairs come from missing documentation. Checking before hand-off is the cheapest place to catch it.",
                "Office sends straight to the supplier (simpler under HIPAA, but unchecked).",
              ],
              [
                "Billing code",
                "K0001 exactly. Any substitute rules the supplier out.",
                "Lightweight codes carry extra Medicare conditions (a face-to-face visit, a written order before delivery). A swap could leave the patient with a denied claim.",
                "Accepting an equivalent chair.",
              ],
              [
                "Assignment",
                "Asked of every supplier; a no rules them out.",
                "A supplier that does not accept assignment can charge her the full price up front. She has no supplemental plan.",
                "Fastest delivery wins.",
              ],
              [
                "Privacy",
                "Qualifying calls share a ZIP and coverage type only. Her name goes out at hand-off.",
                "Minimum necessary: the suppliers we rule out never learn who she is. Nothing happens at all without her recorded consent and HIPAA authorisation.",
                "Giving full details on every call.",
              ],
              [
                "Disclosure",
                "Every call opens by saying it is an AI assistant and that the call is recorded.",
                "Illinois requires all parties to consent to recording. AI-voice calls are checked automatically for it.",
                "A human-sounding agent that does not say so.",
              ],
              [
                "Promises",
                "Every date someone gives becomes a commitment with a due time.",
                "Most of this job is noticing that something did not happen. A ledger makes silence an event.",
                "Polling everyone on a fixed schedule.",
              ],
              [
                "Backup supplier",
                `Keep searching until ${P.supplier.wanted} qualify, ${P.supplier.maxConcurrentCalls} calls at most in flight.`,
                "Failing over costs minutes, not a new search. Ringing the whole list at once would waste suppliers' time and collect promises we then drop.",
                "One supplier; or calling all twelve.",
              ],
              [
                "The patient",
                "One call, a text at every milestone, and a request to call her doctor when the office stalls.",
                "She should never have to ask what is happening. A patient's own call is the strongest lever on a slow office.",
                "Silence until delivery.",
              ],
              [
                "Money",
                "Real fee-schedule figures, computed in code.",
                "A wrong dollar amount sent to a 72-year-old is worse than none. The model may reword the text but cannot change a figure.",
                "Letting the model estimate.",
              ],
              [
                "Asking a person",
                "Fixed limits, a one-screen brief, options to choose from.",
                "The person should be able to decide in a minute without reading the log. \"Try again\" resumes the automation; any other answer hands that track over.",
                "Escalating on any uncertainty; or never.",
              ],
              [
                "Outside world",
                "Everything external sits behind an interface, with a simulated version of each.",
                "The same engine runs on scripted parties in tests, AI voices in a demo, and people in a browser. The engine cannot tell which.",
                "Hard-coding a demo path.",
              ],
            ]}
          />
        </Section>

        <Section title="6. What is real here, and what is simulated">
          <div className="grid grid-cols-1 gap-x-10 gap-y-6 md:grid-cols-2">
            <div>
              <h3 className="pb-1.5 font-semibold">Real</h3>
              <ul className="list-disc space-y-1 pl-4 text-ink-2 marker:text-ink-3">
                <li>The orchestrator: event log, reducer, policy, work table, on Postgres.</li>
                <li>The Medicare rules it applies and the fee-schedule arithmetic.</li>
                <li>
                  <M>Reading</M>: Gemini reads every transcript, and every faxed page as an image.
                </li>
                <li>
                  <M>Voice</M>: when a party is set to &ldquo;AI voice&rdquo; or &ldquo;Me&rdquo;, the agent&apos;s side is a real Vapi voice call with a recording.
                </li>
                <li>The tests: every failure mode, replayed on an in-memory Postgres with the real migrations.</li>
              </ul>
            </div>
            <div>
              <h3 className="flex items-center gap-2 pb-1.5 font-semibold">
                Simulated <Mock>dashed outline</Mock>
              </h3>
              <ul className="list-disc space-y-1 pl-4 text-ink-2 marker:text-ink-3">
                <li>The twelve suppliers, the doctor&apos;s office and the patient: scripted behaviours, one per scenario.</li>
                <li>The phone network. Calls are web audio, not dialled numbers. No real business is ever called.</li>
                <li>Fax and SMS transport. The pages and texts are real content; nothing leaves the system.</li>
                <li>Time. The case clock moves only when you move it.</li>
                <li>Consent and HIPAA authorisation, assumed captured at intake.</li>
              </ul>
            </div>
          </div>
        </Section>

        <Section title="7. Not built yet">
          <ul className="max-w-[78ch] list-disc space-y-1 pl-4 text-ink-2 marker:text-ink-3">
            <li>Dialling real phone numbers, with voicemail detection and phone-tree navigation.</li>
            <li>An e-signature link for the doctor, so a lost fax is not the only route back.</li>
            <li>A status page the patient or her family can open.</li>
            <li>More than one case at a time, with sign-in and a proper work queue for the people who answer escalations.</li>
            <li>Acting on a person&apos;s answer beyond &ldquo;try again&rdquo;: attaching an order by hand, choosing a supplier.</li>
          </ul>
        </Section>
      </main>
      <Footer />
    </div>
  );
}
