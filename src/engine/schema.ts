/**
 * Persistence. The event log is the source of truth; `cases.state` is a
 * cached fold of it that can always be rebuilt by replaying `events`.
 */
import { sql } from "drizzle-orm";
import {
  bigserial,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";
import type { Action, Actor, CaseEvent, CaseState, CallPurpose, Party } from "@/core/types";
import type { CallOutcome } from "./ports";

const instant = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

export const cases = pgTable("cases", {
  id: text("id").primaryKey(),
  createdAt: instant("created_at").notNull().default(sql`now()`),
  state: jsonb("state").$type<CaseState>().notNull(),
  lastSeq: integer("last_seq").notNull().default(0),
  /** MOCK: the simulated counterparties for this case and what they remember. */
  world: jsonb("world").$type<unknown>(),
});

export const events = pgTable(
  "events",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    caseId: text("case_id").notNull().references(() => cases.id, { onDelete: "cascade" }),
    seq: integer("seq").notNull(),
    /** When it happened on the case clock. */
    at: instant("at").notNull(),
    actor: text("actor").$type<Actor>().notNull(),
    type: text("type").notNull(),
    payload: jsonb("payload").$type<CaseEvent>().notNull(),
    recordedAt: instant("recorded_at").notNull().default(sql`now()`),
  },
  (t) => [uniqueIndex("events_case_seq").on(t.caseId, t.seq)],
);

export type ActionStatus = "pending" | "running" | "done" | "failed" | "cancelled";

/** Work with a due time: what the policy wants done, and (in simulation) what the world will do. */
export const dueActions = pgTable(
  "due_actions",
  {
    id: serial("id").primaryKey(),
    caseId: text("case_id").notNull().references(() => cases.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    origin: text("origin").$type<"policy" | "world">().notNull(),
    payload: jsonb("payload").$type<Action | WorldPayload>().notNull(),
    dueAt: instant("due_at").notNull(),
    status: text("status").$type<ActionStatus>().notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    lastError: text("last_error"),
    /** Wall-clock time a worker took this row. A row still "running" long after is an orphan (see Engine.reclaim). */
    claimedAt: instant("claimed_at"),
    finishedAt: instant("finished_at"),
  },
  (t) => [
    uniqueIndex("due_actions_case_key").on(t.caseId, t.key),
    index("due_actions_pending").on(t.status, t.dueAt),
  ],
);

/** MOCK: things the simulated world does at a later time. */
export type WorldPayload =
  | { kind: "world_event"; event: CaseEvent; document?: { id: string; kind: string; content: unknown } }
  | { kind: "call_result"; callId: string; outcome: CallOutcome };

export const calls = pgTable("calls", {
  id: text("id").primaryKey(),
  caseId: text("case_id").notNull().references(() => cases.id, { onDelete: "cascade" }),
  party: jsonb("party").$type<Party>().notNull(),
  purpose: text("purpose").$type<CallPurpose>().notNull(),
  attempt: integer("attempt").notNull(),
  brief: jsonb("brief").$type<Record<string, unknown>>().notNull(),
  provider: text("provider").notNull(),
  providerCallId: text("provider_call_id"),
  status: text("status").$type<"in_progress" | "ended">().notNull(),
  disposition: text("disposition"),
  transcript: text("transcript"),
  recordingUrl: text("recording_url"),
  /** MOCK: what the scripted counterparty really said, for checking extraction. */
  truth: jsonb("truth").$type<unknown>(),
  /** Automated checks on a live call, e.g. "disclosed AI and recording" (from Vapi evaluations). */
  checks: jsonb("checks").$type<{ name: string; passed: boolean }[]>(),
  startedAt: instant("started_at").notNull(),
  endedAt: instant("ended_at"),
  /** Wall-clock time the call was placed. `startedAt` is case time, which is simulated; a live call times out on this. */
  placedAt: instant("placed_at").notNull().default(sql`now()`),
});

export const documents = pgTable("documents", {
  id: text("id").primaryKey(),
  caseId: text("case_id").notNull().references(() => cases.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  direction: text("direction").$type<"in" | "out">().notNull(),
  content: jsonb("content").$type<unknown>().notNull(),
  at: instant("at").notNull(),
});

/** One row. In production this table does not exist: the clock is the wall clock. */
export const simClock = pgTable("sim_clock", {
  id: integer("id").primaryKey(),
  now: instant("now").notNull(),
});
