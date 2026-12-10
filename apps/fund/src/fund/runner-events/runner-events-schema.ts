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
 * The runner events that the runner reports while a team session runs:
 * turns, tool calls, whom the PM called on and how full each agent's context
 * window is, never the text of what was said. The live page uses them to
 * show who is busy and how full each context window is.
 */
export const runnerEvents = pgTable(
  "runner_events",
  {
    teamSessionId: uuid("team_session_id")
      .notNull()
      .references(() => teamSessions.id),
    /** When the runner process that reports the event started. A resumed team session has several runner processes. */
    processStartedAt: timestamp("process_started_at", {
      withTimezone: true,
    }).notNull(),
    /** The event's number in its runner process, counted from 0. */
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
