import { and, inArray, max, ne, sql } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { messageLogEntries, teamSessions } from "../fund-schema.ts";

/** When a team session last began or resumed, or null when none ever did. It leaves out the team session `except`. */
export async function lastSessionStart(
  db: FundDb,
  { except }: { except?: string } = {},
): Promise<Date | null> {
  const resumed = db
    .select({ at: max(messageLogEntries.createdAt) })
    .from(messageLogEntries)
    .where(
      and(
        inArray(messageLogEntries.kind, ["opened", "resumed"]),
        except === undefined
          ? undefined
          : ne(messageLogEntries.teamSessionId, except),
      ),
    );
  const [row] = await db
    .select({
      at: sql`greatest(${max(teamSessions.openedAt)}, (${resumed}))`.mapWith(
        teamSessions.openedAt,
      ),
    })
    .from(teamSessions)
    .where(except === undefined ? undefined : ne(teamSessions.id, except));
  return row.at;
}
