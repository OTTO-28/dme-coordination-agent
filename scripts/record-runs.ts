/**
 * Records the event logs the walkthrough page plays back.
 *
 *   pnpm walkthrough:record
 *
 * Each log is a real run of the engine on an in-memory Postgres against the
 * scripted parties (no model, no network). The page then folds the log with
 * the same reducer and policy the server uses. A test re-records the runs and
 * compares, so the page cannot drift from the code.
 */
import { writeFileSync } from "node:fs";
import { recordRuns } from "../tests/record";

async function main() {
  const runs = await recordRuns();
  const file = "src/walkthrough/runs.json";
  writeFileSync(file, JSON.stringify(runs) + "\n");
  for (const [name, events] of Object.entries(runs)) console.log(`${name.padEnd(24)} ${events.length} events`);
  console.log(`Wrote ${file}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
