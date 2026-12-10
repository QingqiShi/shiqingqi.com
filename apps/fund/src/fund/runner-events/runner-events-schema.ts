import {
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { teamSessions } from "../fund-schema.ts";

/**
 * The runner events, as the runner reports them while a session
 * runs: turns, tool calls and whom the PM called on, never the text of what was said.
 * The live page reads from them who is busy.
 */
export const runnerEvents = pgTable(
  "runner_events",
  {
    teamSessionId: uuid("team_session_id")
      .notNull()
      .references(() => teamSessions.id),
    /** When the runner process that reports it started; a session that was resumed has several. */
    processStartedAt: timestamp("process_started_at", {
      withTimezone: true,
    }).notNull(),
    /** The number of the line in its runner process, from 0. */
    line: integer("line").notNull(),
    at: timestamp("at", { withTimezone: true }).notNull(),
    agent: text("agent"),
    event: text("event").notNull(),
    fields: jsonb("fields").notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.teamSessionId, t.processStartedAt, t.line] }),
  ],
);

export const runnerEventsSchema = { runnerEvents };
