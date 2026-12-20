/**
 * The database the running app uses.
 *
 * - `DATABASE_URL` set: real Postgres (Neon in the deployed demo, or a local
 *   Postgres) over a node-postgres pool. Migrations are applied by
 *   `pnpm db:migrate`, never implicitly at request time.
 * - `DATABASE_URL` empty: a file-backed PGlite in `.data/pglite`, so the demo
 *   runs locally with no setup. Migrations are applied on first use because
 *   nobody else would apply them.
 *
 * One instance per process. Next.js dev reloads modules on every edit, so the
 * handle lives on `globalThis`: two PGlite instances on one directory would
 * corrupt it, and a new pool per reload would leak connections.
 */
import path from "node:path";
import type { Db } from "./db";
import * as schema from "./schema";

const MIGRATIONS = path.join(process.cwd(), "drizzle");
export const PGLITE_DIR = path.join(process.cwd(), ".data", "pglite");

interface Handle {
  db: Db;
  kind: "postgres" | "pglite";
  close(): Promise<void>;
}

const store = globalThis as unknown as { __dmeDb?: Promise<Handle>; __dmeMigrations?: number };

export function getDb(): Promise<Db> {
  return getHandle().then((h) => h.db);
}

export async function getHandle(): Promise<Handle> {
  store.__dmeDb ??= connect().catch((err) => {
    store.__dmeDb = undefined; // let the next request try again
    throw err;
  });
  const h = await store.__dmeDb;
  if (h.kind === "pglite") await migratePglite(h.db);
  return h;
}

/**
 * PGlite has nobody else to migrate it, and `pnpm dev` keeps one handle for
 * its whole life. So apply any migration this process has not applied yet:
 * on first use, and again when a new one appears in drizzle/ while it runs.
 */
async function migratePglite(db: Db) {
  const { readFile } = await import("node:fs/promises");
  const journal = JSON.parse(await readFile(path.join(MIGRATIONS, "meta", "_journal.json"), "utf8")) as { entries: unknown[] };
  if (store.__dmeMigrations === journal.entries.length) return;
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  await migrate(db as never, { migrationsFolder: MIGRATIONS });
  store.__dmeMigrations = journal.entries.length;
}

export async function closeDb() {
  const h = await store.__dmeDb;
  store.__dmeDb = undefined;
  await h?.close();
}

async function connect(): Promise<Handle> {
  const url = process.env.DATABASE_URL?.trim();
  if (url) {
    const { Pool } = await import("pg");
    const { drizzle } = await import("drizzle-orm/node-postgres");
    // Small pool: one serverless instance serves a few concurrent requests at most.
    // Idle connections are dropped quickly because Neon suspends and closes them anyway.
    const pool = new Pool({ connectionString: url, max: 5, idleTimeoutMillis: 10_000 });
    // Without a listener, an idle connection closed by the server would crash the process.
    pool.on("error", (err) => console.error("[db] idle connection error:", err.message));
    return { db: drizzle(pool, { schema }) as unknown as Db, kind: "postgres", close: () => pool.end() };
  }

  // A serverless host has no writable disk and many instances: the embedded database cannot work there.
  if (process.env.VERCEL) throw new Error("DATABASE_URL is not set. The deployed app needs a Postgres connection string.");

  const { mkdir } = await import("node:fs/promises");
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  await mkdir(PGLITE_DIR, { recursive: true });
  const client = new PGlite(PGLITE_DIR);
  const db = drizzle(client, { schema });
  return { db: db as unknown as Db, kind: "pglite", close: () => client.close() };
}

/** Apply migrations to whichever database `getDb` would use. Used by `pnpm db:migrate`. */
export async function migrateRuntimeDb(): Promise<Handle["kind"]> {
  const h = await getHandle();
  if (h.kind === "pglite") return h.kind; // already migrated on connect
  const { migrate } = await import("drizzle-orm/node-postgres/migrator");
  await migrate(h.db as never, { migrationsFolder: MIGRATIONS });
  return h.kind;
}
