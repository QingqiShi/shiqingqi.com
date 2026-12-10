import { inArray, max, sql } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { messageLogEntries, teamSessions } from "../fund-schema.ts";

/** When a team session last began or resumed, or null when none ever did. */
export async function lastSessionStart(db: FundDb): Promise<Date | null> {
  const resumed = db
    .select({ at: max(messageLogEntries.createdAt) })
    .from(messageLogEntries)
    .where(inArray(messageLogEntries.kind, ["opened", "resumed"]));
  const [row] = await db
    .select({
      at: sql`greatest(${max(teamSessions.openedAt)}, (${resumed}))`.mapWith(
        teamSessions.openedAt,
      ),
    })
    .from(teamSessions);
  return row.at;
}
