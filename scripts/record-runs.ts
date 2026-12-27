/**
 * Records the event logs and the faxes the walkthrough page shows.
 *
 *   pnpm walkthrough:record
 *
 * Each log is a real run of the engine on an in-memory Postgres against the
 * scripted parties (no model, no network). The page then folds the log with
 * the same reducer and policy the server uses. A test re-records the runs and
 * the faxes and compares, so the page cannot drift from the code.
 *
 * The pages that come back are PDFs. They are copied to public/faxes, with a
 * picture of each made by macOS Quick Look; on another system the pictures
 * have to be made by hand.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { recordFaxes, recordRuns } from "../tests/record";

async function main() {
  const runs = await recordRuns();
  const file = "src/walkthrough/runs.json";
  writeFileSync(file, JSON.stringify(runs) + "\n");
  for (const [name, events] of Object.entries(runs)) console.log(`${name.padEnd(24)} ${events.length} events`);
  console.log(`Wrote ${file}`);

  const { samples, pdfs } = await recordFaxes();
  const faxFile = "src/walkthrough/faxes.json";
  const text = JSON.stringify(samples, null, 1) + "\n";
  const dir = "public/faxes";
  // A PDF carries the time it was made, so leave the files alone when nothing on the pages changed.
  if (existsSync(faxFile) && readFileSync(faxFile, "utf8") === text && Object.keys(pdfs).every((id) => existsSync(`${dir}/${id}.png`))) return console.log("Faxes unchanged");
  mkdirSync(dir, { recursive: true });
  for (const [id, pdf] of Object.entries(pdfs)) {
    writeFileSync(`${dir}/${id}.pdf`, Buffer.from(pdf, "base64"));
    if (process.platform !== "darwin") continue;
    execFileSync("qlmanage", ["-t", "-s", "1600", "-o", dir, `${dir}/${id}.pdf`], { stdio: "ignore" });
    renameSync(`${dir}/${id}.pdf.png`, `${dir}/${id}.png`);
  }
  writeFileSync(faxFile, text);
  console.log(`Wrote ${faxFile} and ${Object.keys(pdfs).length} pages in ${dir}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
