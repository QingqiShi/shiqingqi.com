import {
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { meetings } from "../fund-schema.ts";

/**
 * Where the parts of the seats' transcripts are: each row names one blob of
 * the fund's blob store that holds the entries of the lines `from_line` up
 * to `to_line` of one agent session's transcript. The entries themselves
 * are never in the database.
 */
export const transcriptChunks = pgTable(
  "transcript_chunks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    meetingId: uuid("meeting_id")
      .notNull()
      .references(() => meetings.id),
    seat: text("seat").notNull(),
    agentSessionId: text("agent_session_id").notNull(),
    fromLine: integer("from_line").notNull(),
    toLine: integer("to_line").notNull(),
    pathname: text("pathname").notNull(),
    /** The bytes of its entries as JSON, before compression. */
    bytes: integer("bytes").notNull(),
    firstAt: timestamp("first_at", { withTimezone: true }).notNull(),
    lastAt: timestamp("last_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique("transcript_chunks_start_key").on(
      t.meetingId,
      t.agentSessionId,
      t.fromLine,
    ),
    index("transcript_chunks_seat_idx").on(t.meetingId, t.seat),
  ],
);

export const transcriptSchema = { transcriptChunks };
