/** What has been measured, what is simulated, and what is missing. Figures come from the saved eval results. */
import hard from "../../../docs/eval/gemini-3.5-flash-lite.hard.json";
import main from "../../../docs/eval/gemini-3.5-flash-lite.json";

const FIELDS = main.summary.fieldsChecked;
const WRONG = Math.round(FIELDS * (1 - parseFloat(main.summary.fieldAccuracy) / 100));

export function Proof() {
  return (
    <div className="grid grid-cols-1 gap-x-12 gap-y-8 lg:grid-cols-[1.1fr_1fr]">
      <div>
        <h2 className="text-[15px] font-semibold">Does the model read correctly?</h2>
        <p className="mt-1 text-[13px] text-ink-2">
          {FIELDS} fields from {main.summary.items} transcripts and faxed pages, one square each. Red is wrong.
        </p>
        <div aria-hidden className="mt-2 flex max-w-[560px] flex-wrap gap-[2px]">
          {Array.from({ length: FIELDS }, (_, i) => (
            <span key={i} className={`h-[8px] w-[8px] ${i >= FIELDS - WRONG ? "bg-bad" : "bg-model/45"}`} />
          ))}
        </div>
        <ul className="mt-3 space-y-1 text-[13px] text-ink-2">
          <li>
            <span className="font-semibold text-ink">{main.summary.falseYes} false yeses.</span> The mistake that matters is reading a hedge as a yes.
          </li>
          <li>
            <span className="font-semibold text-ink">
              {main.summary.decisionsChecked} of {main.summary.decisionsChecked} decisions
            </span>{" "}
            came out the same as with perfect reading.
          </li>
          <li>
            <span className="font-semibold text-ink">{hard.summary.items} hand-written hard calls</span> were added because a script wrote the first set, so it is easy. They found one false yes, now
            fixed. They pass today, but they are a regression set, not a fresh measurement.
          </li>
        </ul>

        <h2 className="mt-6 text-[15px] font-semibold">Does code do the right thing?</h2>
        <ul className="mt-1 space-y-1 text-[13px] text-ink-2">
          <li>Every failure in the brief is a test: the whole case, on a real Postgres, with no model and no network.</li>
          <li>Random worlds are generated on every test run and checked for things that must never happen: a silent stall, her name on a qualifying call, unchecked paperwork reaching a supplier.</li>
          <li>The runs on this page are re-recorded by a test. If the code changes behaviour, the test fails.</li>
        </ul>
      </div>

      <div className="space-y-6">
        {[
          {
            t: "Real",
            c: "border-ink",
            l: ["The engine, the policy and the Medicare rules", "Gemini reading transcripts, and pages as images", "The voice agent, when a phone is set to AI voice or Me", "The fee-schedule figures"],
          },
          {
            t: "Simulated",
            c: "border-dashed border-ink-3",
            l: ["The suppliers, the office and Eleanor", "The phone network: no real number is dialled", "Fax and SMS delivery", "Time, and her consent at intake"],
          },
          {
            t: "Not built, in the order to build it",
            c: "border-rule",
            l: ["One real phone line, with voicemail and phone trees. The largest unknown", "An e-signature link for the doctor", "Reading measured on recorded voices, not scripts", "Many cases at once, sign-in, and a queue for the people who answer"],
          },
        ].map((g) => (
          <div key={g.t} className={`border-l-[3px] pl-4 ${g.c}`}>
            <h2 className="text-[15px] font-semibold">{g.t}</h2>
            <ul className="mt-1 space-y-0.5 text-[13px] text-ink-2">
              {g.l.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}
