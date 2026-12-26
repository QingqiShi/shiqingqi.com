import { bigint, index, pgTable, text, timestamp } from "drizzle-orm/pg-core";

/**
 * Every edit that the user saved. Rows are only added: the newest row of an
 * agent's key is the current edit, and the older ones are its history.
 */
export const harnessEdits = pgTable(
  "harness_edits",
  {
    id: bigint("id", { mode: "number" })
      .primaryKey()
      .generatedAlwaysAsIdentity(),
    agentId: text("agent_id").notNull(),
    key: text("key").notNull(),
    /** Null when the user went back to the text in the code. */
    value: text("value"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("harness_edits_newest_idx").on(
      table.agentId,
      table.key,
      // The order of a plain `ORDER BY id DESC`. drizzle's default is NULLS
      // LAST, and Postgres does not use such an index for that order.
      table.id.desc().nullsFirst(),
    ),
  ],
);

export const editsSchema = { harnessEdits };
