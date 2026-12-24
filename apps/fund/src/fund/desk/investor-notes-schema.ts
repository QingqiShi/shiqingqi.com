import { sql } from "drizzle-orm";
import { check, index, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { formerTeamMark } from "../former-team-mark.ts";
import { createdAt } from "../fund-schema.ts";

/**
 * A note that the user, as the fund's investor, writes to the portfolio
 * manager. The next session's portfolio manager reads it with
 * get_investor_notes (`getInvestorNotes`), except the notes written to the
 * former team.
 */
export const investorNotes = pgTable(
  "investor_notes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    body: text("body").notNull(),
    createdAt: createdAt(),
    /** It was written to the former team, which the portfolio manager no longer is. */
    archived: formerTeamMark(),
  },
  (t) => [
    index("investor_notes_created_at_idx").on(t.createdAt),
    check("investor_notes_body_check", sql`btrim(${t.body}) <> ''`),
  ],
);

export const investorNotesSchema = { investorNotes };
