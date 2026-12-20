/**
 * Open the demo case with a scenario and play it until nothing is scheduled,
 * on the same database the app uses. Prints the event log.
 *
 *   pnpm demo:play                 # baseline
 *   pnpm demo:play pcpNeverAnswers
 */
import { formatLocal } from "@/core/time";
import { closeDb } from "@/engine/db.runtime";
import { advance, isScenario, resetCase, type ScenarioName } from "@/server/controls";
import { getEngine } from "@/server/engine";
import { DEMO_CASE_ID } from "@/sim/fixtures";
import { SCENARIOS } from "@/sim/scenarios";

const arg = process.argv[2] ?? "baseline";
if (!isScenario(arg)) {
  console.error(`Unknown scenario "${arg}". One of: ${Object.keys(SCENARIOS).join(", ")}`);
  process.exit(1);
}
const name: ScenarioName = arg;

async function main() {
  const engine = await getEngine();
  const started = Date.now();
  await resetCase(engine, name);
  for (;;) {
    const r = await advance(engine, { kind: "quiet" });
    if (r.quiet) break;
  }

  const state = await engine.loadState(DEMO_CASE_ID);
  for (const e of await engine.loadEvents(DEMO_CASE_ID))
    console.log(`${formatLocal(e.at).padEnd(22)} ${e.actor.padEnd(7)} ${e.event.type}`);
  console.log(
    `\n${name}: status=${state.status}, supplier=${state.handoff.supplierId ?? "-"}, order=${state.order.stage}, ` +
      `open escalations=[${state.escalations.filter((x) => x.status === "open").map((x) => x.kind).join(", ")}] ` +
      `in ${((Date.now() - started) / 1000).toFixed(1)}s`,
  );
  await closeDb();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
