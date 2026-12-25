import { and, eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { teamSessions } from "../fund-schema.ts";
import { exchangeDate } from "../market/exchange-date.ts";
import { MARKET_TIME_ZONE } from "../trading-terms.ts";

/**
 * Whether the words of `row` can still change:
 * the open team session wrote it, on the same New York day, and nothing has
 * judged it. Later than that, its words are what it is judged by. The day
 * counts because a team session can resume days after it began. The lock keeps
 * the session from ending before the caller's transaction does, so call it in
 * the transaction that stores the words.
 */
export async function canReword(
  db: FundDb,
  row: { teamSessionId: string | null; writtenAt: Date; outcome?: unknown },
  { teamSessionId, today }: { teamSessionId: string | null; today: string },
): Promise<boolean> {
  if (
    teamSessionId === null ||
    row.teamSessionId !== teamSessionId ||
    exchangeDate(row.writtenAt, MARKET_TIME_ZONE) !== today ||
    (row.outcome ?? null) !== null
  ) {
    return false;
  }
  const open = await db
    .select({ id: teamSessions.id })
    .from(teamSessions)
    .where(
      and(eq(teamSessions.id, teamSessionId), eq(teamSessions.status, "open")),
    )
    .for("share");
  return open.length === 1;
}
