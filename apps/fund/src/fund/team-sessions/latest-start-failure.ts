import { desc } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { startReports } from "../team-start/start-reports-schema.ts";
import { lastSessionStart } from "./last-session-start.ts";

/**
 * The latest report of a start that made no session, or null when a session
 * has begun or been resumed since that report.
 */
export async function latestStartFailure(
  db: FundDb,
): Promise<{ reportedAt: Date; reason: string } | null> {
  const latest = (
    await db
      .select({
        reportedAt: startReports.reportedAt,
        reason: startReports.reason,
      })
      .from(startReports)
      .orderBy(desc(startReports.reportedAt))
      .limit(1)
  ).at(0);
  if (latest === undefined) return null;
  const lastStart = await lastSessionStart(db);
  return lastStart !== null && lastStart >= latest.reportedAt ? null : latest;
}
