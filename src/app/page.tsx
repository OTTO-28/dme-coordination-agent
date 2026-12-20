/**
 * The case page. Top to bottom: the simulator's controls (dark bar), the case
 * at a glance, anything waiting on a person, then the four tracks on the left
 * and the activity feed on the right.
 */
import { callInstructions } from "@/adapters/vapi/prompts";
import { formatLocal } from "@/core/time";
import type { CaseState, Party } from "@/core/types";
import { getEngine } from "@/server/engine";
import { loadCaseView } from "@/server/view";
import { SCENARIO_INFO, SCENARIOS } from "@/sim/scenarios";
import { partyName, PURPOSE } from "@/ui/describe";
import { Footer, TopBar } from "./_components/chrome";
import { ScenarioList, ScenarioMenu, Transport, type ScenarioGroup } from "./_components/controls";
import { LiveCall, PhonesMenu, Poller } from "./_components/live";
import { Commitments, Inbox, Phone, Schedule, Summary } from "./_components/panels";
import { Timeline } from "./_components/timeline";
import { DoctorsOrder, Handoff, Patient, Suppliers } from "./_components/tracks";
import { Section } from "./_components/ui";
import { describeAction } from "@/ui/describe";

/**
 * The buttons on this page run Server Actions, and one step can include a
 * model reading with retries. Give them room; the reader's own budget is
 * sized to stay well inside this (see adapters/gemini/client.ts).
 */
export const maxDuration = 300;

function scenarioGroups(): ScenarioGroup[] {
  const groups: ScenarioGroup[] = [];
  for (const name of Object.keys(SCENARIOS) as (keyof typeof SCENARIOS)[]) {
    const info = SCENARIO_INFO[name];
    let g = groups.find((x) => x.group === info.group);
    if (!g) groups.push((g = { group: info.group, items: [] }));
    g.items.push({ name, label: info.label, expect: info.expect });
  }
  return groups;
}

/** How a person should play a party when they answer its phone in the browser. */
function role(s: CaseState, p: Party): string {
  if (p.kind === "supplier") return `whoever answers the phone at ${partyName(s, p)}`;
  if (p.kind === "pcp") return `the front desk at ${s.intake.pcp.practice}, ${s.intake.pcp.name}'s office`;
  return `${s.intake.patient.name}, the patient`;
}

export default async function Page() {
  const view = await loadCaseView(await getEngine());
  const groups = scenarioGroups();

  if (!view)
    return (
      <div className="min-h-screen">
        <TopBar at="case" />
        <main className="mx-auto max-w-2xl px-6 py-12">
          <h1 className="text-[26px] font-semibold tracking-tight">Start a case</h1>
          <p className="mt-3 text-[15px] leading-relaxed text-ink-2">
            Eleanor Martinez, 72, needs a standard manual wheelchair on Original Medicare. The system calls suppliers, gets her doctor&apos;s signed order, hands off to a supplier, keeps her
            informed, and asks a person only when it must. Everything outside the system is simulated, on a clock you control.
          </p>
          <p className="mb-6 mt-2 text-[15px] leading-relaxed text-ink-2">Choose how the outside world should behave. The first one is the plain run.</p>
          <ScenarioList groups={groups} current={null} />
        </main>
        <Footer />
      </div>
    );

  const s = view.state;
  const live = view.live;
  const ringing = live ? live.providerCallId === `pending:${live.id}` : false;
  const next = view.pending.find((p) => p.origin === "policy");
  const scenario = view.scenario ? SCENARIO_INFO[view.scenario] : null;

  return (
    <div className="min-h-screen">
      <Poller live={live !== null} />
      <TopBar
        at="case"
        below={
          live && (
            <LiveCall
              key={live.id}
              callId={live.id}
              provider={live.provider}
              ringing={ringing}
              who={partyName(s, live.party)}
              role={role(s, live.party)}
              purpose={PURPOSE[live.purpose]}
              task={callInstructions(live.purpose, live.brief)}
            />
          )
        }
      >
        {/* Dashed outline: these controls drive the simulated world, not the system. */}
        <div className="ml-auto flex flex-wrap items-center gap-x-1 gap-y-1 rounded-[3px] border border-dashed border-ink-3 py-0.5 pl-1 pr-1.5" title="Simulation controls">
          <ScenarioMenu key={view.scenario ?? "none"} current={view.scenario} groups={groups} />
          {view.voice && (
            <PhonesMenu
              current={view.switchboard}
              parties={[
                { key: "pcp", label: s.intake.pcp.practice, role: "doctor's office" },
                { key: "patient", label: s.intake.patient.name, role: "patient" },
                ...s.callOrder.map((id) => ({ key: id, label: s.suppliers[id].name, role: "supplier" })),
              ]}
            />
          )}
          <span className="mx-1 h-4 w-px bg-rule" />
          <span className="px-1 font-mono text-xs" title="Case clock, Chicago time. Simulated: nothing happens until you move it.">
            {formatLocal(view.now)}
          </span>
          <Transport quiet={view.pending.length === 0} locked={live !== null} next={next ? describeAction(s, next.payload) : null} />
        </div>
      </TopBar>

      <main className="mx-auto max-w-[1480px] px-6 pb-6 pt-6">
        <Summary view={view} liveText={live ? (ringing ? `Ringing ${partyName(s, live.party)}, waiting for someone to pick up` : `On a live call with ${partyName(s, live.party)}`) : null} />
        {scenario && (
          <p className="mt-1 text-xs text-ink-3">
            Scenario: {scenario.label.charAt(0).toLowerCase() + scenario.label.slice(1)}. Expected: {scenario.expect.charAt(0).toLowerCase() + scenario.expect.slice(1)}
          </p>
        )}
        <div className="mt-6 empty:hidden">
          <Inbox s={s} />
        </div>

        <div className="mt-8 grid grid-cols-1 gap-x-10 gap-y-8 lg:grid-cols-12">
          <div className="space-y-8 lg:col-span-7">
            <Suppliers s={s} />
            <DoctorsOrder s={s} />
            <div className="grid grid-cols-1 gap-x-10 gap-y-8 md:grid-cols-2">
              <Handoff s={s} />
              <Schedule view={view} />
            </div>
            <div className="grid grid-cols-1 gap-x-10 gap-y-8 md:grid-cols-2">
              <div className="space-y-8">
                <Patient s={s} />
                <Commitments s={s} now={view.now} />
              </div>
              <Phone s={s} />
            </div>
          </div>

          <aside className="lg:col-span-5">
            <div className="lg:sticky lg:top-[68px]">
              <Section
                id="activity"
                title="Activity"
                aside={
                  <>
                    {view.events.length} events, newest first ·{" "}
                    {view.llm.mode === "gemini" ? (
                      <>
                        read by <span className="font-mono text-model">{view.llm.reader}</span>
                      </>
                    ) : (
                      "scripted reading, no model"
                    )}
                  </>
                }
              >
                <Timeline view={view} />
              </Section>
            </div>
          </aside>
        </div>
      </main>
      <Footer />
    </div>
  );
}
