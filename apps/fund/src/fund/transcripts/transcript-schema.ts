import {
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { teamSessions } from "../fund-schema.ts";

/**
 * Locates the parts of the agents' transcripts. Each row names one blob in
 * the fund's blob store, which holds the entries of the lines `from_line` up
 * to `to_line` of one agent session's transcript. The entries themselves
 * are never stored in the database.
 */
export const transcriptChunks = pgTable(
  "transcript_chunks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    teamSessionId: uuid("team_session_id")
      .notNull()
      .references(() => teamSessions.id),
    agent: text("agent").notNull(),
    agentSessionId: text("agent_session_id").notNull(),
    fromLine: integer("from_line").notNull(),
    toLine: integer("to_line").notNull(),
    pathname: text("pathname").notNull(),
    /** The size of its entries as JSON in bytes, before compression. */
    bytes: integer("bytes").notNull(),
    firstAt: timestamp("first_at", { withTimezone: true }).notNull(),
    lastAt: timestamp("last_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique("transcript_chunks_start_key").on(
      t.teamSessionId,
      t.agentSessionId,
      t.fromLine,
    ),
    index("transcript_chunks_agent_idx").on(t.teamSessionId, t.agent),
  ],
);

export const transcriptSchema = { transcriptChunks };
