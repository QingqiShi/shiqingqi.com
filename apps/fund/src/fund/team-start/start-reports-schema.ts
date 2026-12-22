import { index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

/**
 * The runner's report that it started but did not run a team session, with
 * the reason. The site shows the latest report until a team session begins
 * or resumes after it.
 */
export const startReports = pgTable(
  "start_reports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    reportedAt: timestamp("reported_at", { withTimezone: true }).notNull(),
    reason: text("reason").notNull(),
  },
  (t) => [index("start_reports_reported_at_idx").on(t.reportedAt)],
);

export const startReportsSchema = { startReports };
