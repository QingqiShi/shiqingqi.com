import { integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

/**
 * Each runner call that changes something and carried a request id, so
 * that a call the runner sends again after a lost answer gets the same
 * answer and has its effect only once. The call claims the id first; the
 * answer is committed with the tool's change. A server error deletes the
 * claim.
 */
export const runnerRequests = pgTable("runner_requests", {
  id: uuid("id").primaryKey(),
  tool: text("tool").notNull(),
  /** Null while the call still runs. */
  status: integer("status"),
  /** The JSON text of the answer as it was sent; null while the call still runs. */
  body: text("body"),
  /** When the call that runs it claimed the id. */
  claimedAt: timestamp("claimed_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const runnerRequestsSchema = { runnerRequests };
