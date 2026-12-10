import { desc, inArray, max } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import {
  teamSessions,
  messageLogEntries,
  startReports,
} from "../fund-schema.ts";

/**
 * The latest report of a start that made no session, while no session has
 * begun or been resumed after it; null otherwise.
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
  const [opened] = await db
    .select({ at: max(teamSessions.openedAt) })
    .from(teamSessions);
  const [resumed] = await db
    .select({ at: max(messageLogEntries.createdAt) })
    .from(messageLogEntries)
    .where(inArray(messageLogEntries.kind, ["opened", "resumed"]));
  const lastStart = [opened.at, resumed.at]
    .filter((at): at is Date => at !== null)
    .reduce<Date | null>(
      (newest, at) => (newest === null || at > newest ? at : newest),
      null,
    );
  return lastStart !== null && lastStart >= latest.reportedAt ? null : latest;
}
