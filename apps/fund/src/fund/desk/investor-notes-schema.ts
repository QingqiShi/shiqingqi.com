import { sql } from "drizzle-orm";
import { check, index, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { createdAt } from "../fund-schema.ts";

/**
 * A note that the user, as the fund's investor, writes to the portfolio
 * manager. The portfolio manager reads it with get_investor_notes.
 */
export const investorNotes = pgTable(
  "investor_notes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    body: text("body").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("investor_notes_created_at_idx").on(t.createdAt),
    check("investor_notes_body_check", sql`btrim(${t.body}) <> ''`),
  ],
);

export const investorNotesSchema = { investorNotes };
