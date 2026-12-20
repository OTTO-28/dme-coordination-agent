/**
 * Apply the SQL migrations in ./drizzle to the app's database:
 * Postgres when DATABASE_URL is set, otherwise the local PGlite in .data/.
 *
 *   pnpm db:migrate
 */
import { closeDb, migrateRuntimeDb } from "@/engine/db.runtime";

async function main() {
  const kind = await migrateRuntimeDb();
  console.log(`Migrations applied (${kind}).`);
  await closeDb();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
