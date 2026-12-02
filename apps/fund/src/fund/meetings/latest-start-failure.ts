import { desc, inArray, max } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { meetings, recordEntries, startReports } from "../fund-schema.ts";

/**
 * The latest report of a start that made no session, while no session has
 * begun or been carried on after it; null otherwise.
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
    .select({ at: max(meetings.openedAt) })
    .from(meetings);
  const [resumed] = await db
    .select({ at: max(recordEntries.createdAt) })
    .from(recordEntries)
    .where(inArray(recordEntries.kind, ["opened", "resumed"]));
  const lastStart = [opened.at, resumed.at]
    .filter((at): at is Date => at !== null)
    .reduce<Date | null>(
      (newest, at) => (newest === null || at > newest ? at : newest),
      null,
    );
  return lastStart !== null && lastStart >= latest.reportedAt ? null : latest;
}
