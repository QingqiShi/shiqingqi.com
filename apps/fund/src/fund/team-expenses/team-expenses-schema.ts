import { sql } from "drizzle-orm";
import {
  check,
  doublePrecision,
  index,
  integer,
  pgTable,
  text,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt, day, teamSessions } from "../fund-schema.ts";

/**
 * What the team's model usage costs at the list price that the Claude Agent
 * SDK reports: one row for each agent that had a cost in one runner process.
 * The fund pays a share of it (`chargedUsd`). The runner books the rows from its metrics files
 * (`record_expenses`). `date` is the date of the team session, and
 * `processIndex` is the runner process's position in that session's
 * metrics file. The rows are not in the book: the book's cash mirrors the
 * broker account, and no one pays these costs from it. They lower only the
 * fund's net value and its return, and only those dated on or after the
 * fund's start (`FundStart`).
 */
export const teamExpenses = pgTable(
  "team_expenses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    teamSessionId: uuid("team_session_id")
      .notNull()
      .references(() => teamSessions.id),
    date: day("date").notNull(),
    processIndex: integer("process_index").notNull(),
    agentId: text("agent_id").notNull(),
    amountUsd: doublePrecision("amount_usd").notNull(),
    /** `<session key>#<process index>:<agent id>`, so that a resent entry is booked only once. */
    dedupeKey: text("dedupe_key").notNull().unique(),
    createdAt: createdAt(),
  },
  (t) => [
    index("team_expenses_team_session_id_idx").on(t.teamSessionId),
    check("team_expenses_amount_usd_check", sql`${t.amountUsd} > 0`),
  ],
);

export const teamExpensesSchema = { teamExpenses };
