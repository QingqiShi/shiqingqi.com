import {
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { meetings } from "../fund-schema.ts";

/**
 * The lines of the runner's timeline, as it reports them while a session
 * runs: turns, tool calls and the floor, never the text of what was said.
 * The live page reads from it who is at work.
 */
export const timelineEvents = pgTable(
  "timeline_events",
  {
    meetingId: uuid("meeting_id")
      .notNull()
      .references(() => meetings.id),
    /** When the run of the runner that reports it started its timeline; a session that was carried on has several. */
    run: timestamp("run", { withTimezone: true }).notNull(),
    /** The number of the line in its run, from 0. */
    line: integer("line").notNull(),
    at: timestamp("at", { withTimezone: true }).notNull(),
    seat: text("seat"),
    event: text("event").notNull(),
    fields: jsonb("fields").notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.meetingId, t.run, t.line] })],
);

export const timelineSchema = { timelineEvents };
