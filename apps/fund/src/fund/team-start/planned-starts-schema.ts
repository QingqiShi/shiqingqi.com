import { pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { createdAt, teamSessions } from "../fund-schema.ts";

/**
 * A session that the portfolio manager planned besides the scheduled one.
 * From `start_at` on, the Mac's listener claims it and starts a runner
 * process. When no one claims or cancels it within two hours, it is missed
 * and never starts.
 */
export const plannedStarts = pgTable("planned_starts", {
  id: uuid("id").primaryKey().defaultRandom(),
  /** The team session that planned it. */
  teamSessionId: uuid("team_session_id")
    .notNull()
    .references(() => teamSessions.id),
  startAt: timestamp("start_at", { withTimezone: true }).notNull(),
  /** Why the session should start then. The investor reads it on the Manager page. */
  reason: text("reason").notNull(),
  createdAt: createdAt(),
  claimedAt: timestamp("claimed_at", { withTimezone: true }),
  cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
  cancelledBy: text("cancelled_by", { enum: ["investor", "pm"] }),
});

export const plannedStartsSchema = { plannedStarts };
