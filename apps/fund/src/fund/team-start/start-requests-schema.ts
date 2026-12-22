import { index, pgTable, timestamp, uuid } from "drizzle-orm/pg-core";

/**
 * The user's request, from the Manager page, that the team start work. The Mac's
 * listener claims it and starts a runner process. A request that no one
 * claims or cancels expires 15 minutes after it was made.
 */
export const startRequests = pgTable(
  "start_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    requestedAt: timestamp("requested_at", { withTimezone: true }).notNull(),
    claimedAt: timestamp("claimed_at", { withTimezone: true }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
  },
  (t) => [index("start_requests_requested_at_idx").on(t.requestedAt)],
);

export const startRequestsSchema = { startRequests };
