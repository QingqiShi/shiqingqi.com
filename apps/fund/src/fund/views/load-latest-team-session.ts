import { desc } from "drizzle-orm";
import "server-only";
import type { FundDb } from "#src/db/types.ts";
import { teamSessions } from "../fund-schema.ts";
import type { TeamSession } from "../types.ts";
import { loadSessionEnds, type SessionEnd } from "./load-session-ends.ts";
import { marketToday } from "./market-today.ts";

/** The team session that began last, whatever its status. */
export interface LatestTeamSession
  extends
    Pick<TeamSession, "id" | "status" | "openedAt" | "archived">,
    SessionEnd {
  /** It began, resumed or ended today, by the New York date. */
  workedToday: boolean;
}

export async function loadLatestTeamSession(
  db: FundDb,
  today: string,
): Promise<LatestTeamSession | null> {
  const latest = (
    await db
      .select({
        id: teamSessions.id,
        status: teamSessions.status,
        minutes: teamSessions.minutes,
        openedAt: teamSessions.openedAt,
        archived: teamSessions.archived,
        updatedAt: teamSessions.updatedAt,
      })
      .from(teamSessions)
      .orderBy(desc(teamSessions.openedAt), desc(teamSessions.id))
      .limit(1)
  ).at(0);
  if (latest === undefined) return null;
  const { updatedAt, minutes, ...session } = latest;
  const endOf = await loadSessionEnds(db, [latest]);
  return {
    ...session,
    workedToday: marketToday(updatedAt) >= today,
    ...endOf(session.id),
  };
}
