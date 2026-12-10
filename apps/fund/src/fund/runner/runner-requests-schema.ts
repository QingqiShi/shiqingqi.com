import { integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

/**
 * One row for each runner call that changes something and has a request id.
 * When the runner sends a call again because it lost the answer, the row
 * gives it the same answer, and the call changes nothing a second time. The
 * call claims the id first, and commits the answer together with the tool's
 * change. A server error deletes the claim.
 */
export const runnerRequests = pgTable("runner_requests", {
  id: uuid("id").primaryKey(),
  tool: text("tool").notNull(),
  /** Null while the call still runs. */
  status: integer("status"),
  /** The JSON text of the answer as it was sent; null while the call still runs. */
  body: text("body"),
  /** When the call claimed the id. A call that takes over a dead claim sets it again. */
  claimedAt: timestamp("claimed_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const runnerRequestsSchema = { runnerRequests };
