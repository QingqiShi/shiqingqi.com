import { count, desc, eq } from "drizzle-orm";
import "server-only";
import type { FundDb } from "#src/db/types.ts";
import { orders, teamSessions } from "../fund-schema.ts";
import type { SessionClosing } from "../message-log/session-closing.ts";
import type { TeamSession } from "../types.ts";
import { loadSessionEnds } from "./load-session-ends.ts";

/** How many of the latest sessions the manager's page lists, each with its summary. */
const LATEST = 14;

type SessionRow = Pick<TeamSession, "id" | "status" | "openedAt">;

export interface SessionSummaryItem extends SessionRow {
  closing: SessionClosing;
}

export interface SessionListItem extends SessionRow {
  minutes: string | null;
  orders: number;
}

function countSessions(db: FundDb, archived: boolean) {
  return db
    .select({ n: count() })
    .from(teamSessions)
    .where(eq(teamSessions.archived, archived))
    .then((rows) => rows[0].n);
}

/** The current team's latest sessions with how each ended, newest first, and how many sessions each team has had. */
export async function loadLatestSessions(db: FundDb): Promise<{
  latest: SessionSummaryItem[];
  current: number;
  former: number;
}> {
  const [rows, current, former] = await Promise.all([
    db
      .select({
        id: teamSessions.id,
        status: teamSessions.status,
        minutes: teamSessions.minutes,
        openedAt: teamSessions.openedAt,
      })
      .from(teamSessions)
      .where(eq(teamSessions.archived, false))
      .orderBy(desc(teamSessions.openedAt), desc(teamSessions.id))
      .limit(LATEST),
    countSessions(db, false),
    countSessions(db, true),
  ]);
  const endOf = await loadSessionEnds(db, rows);
  return {
    latest: rows.map(({ minutes: _minutes, ...row }) => ({
      ...row,
      closing: endOf(row.id).closing,
    })),
    current,
    former,
  };
}

/** The newest `limit` sessions of the current team or of the former one, newest first, with how many orders each proposed. `hasMore` says whether older ones are left. Only the former team wrote minutes. */
export async function loadSessionList(
  db: FundDb,
  { archived, limit }: { archived: boolean; limit: number },
): Promise<{ sessions: SessionListItem[]; hasMore: boolean }> {
  const rows = await db
    .select({
      id: teamSessions.id,
      status: teamSessions.status,
      minutes: teamSessions.minutes,
      openedAt: teamSessions.openedAt,
      orders: count(orders.id),
    })
    .from(teamSessions)
    .leftJoin(orders, eq(orders.teamSessionId, teamSessions.id))
    .where(eq(teamSessions.archived, archived))
    .groupBy(teamSessions.id)
    .orderBy(desc(teamSessions.openedAt), desc(teamSessions.id))
    .limit(limit + 1);
  return { sessions: rows.slice(0, limit), hasMore: rows.length > limit };
}
