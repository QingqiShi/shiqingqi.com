import { and, count, eq, lt, or } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { teamSessions } from "../fund-schema.ts";
import type { TeamSession } from "../types.ts";

type Keyed = Pick<TeamSession, "id" | "date" | "openedAt">;

function keyOf(date: string, ordinal: number): string {
  return ordinal === 1 ? date : `${date}-${String(ordinal)}`;
}

function earlier(a: Keyed, b: Keyed): boolean {
  const at = a.openedAt.getTime() - b.openedAt.getTime();
  return at < 0 || (at === 0 && a.id < b.id);
}

/**
 * Each session's name in the runner's files: the date for the first session
 * on a date, then `<date>-2`, `<date>-3` and so on, in the order the
 * sessions began.
 */
export function sessionKeys(rows: readonly Keyed[]): Map<string, string> {
  const keys = new Map<string, string>();
  for (const row of rows) {
    const before = rows.filter(
      (other) => other.date === row.date && earlier(other, row),
    ).length;
    keys.set(row.id, keyOf(row.date, before + 1));
  }
  return keys;
}

/** One session's name in the runner's files (`sessionKeys`). */
export async function loadSessionKey(
  db: Pick<FundDb, "select">,
  teamSession: Keyed,
): Promise<string> {
  const [row] = await db
    .select({ n: count() })
    .from(teamSessions)
    .where(
      and(
        eq(teamSessions.date, teamSession.date),
        or(
          lt(teamSessions.openedAt, teamSession.openedAt),
          and(
            eq(teamSessions.openedAt, teamSession.openedAt),
            lt(teamSessions.id, teamSession.id),
          ),
        ),
      ),
    );
  return keyOf(teamSession.date, row.n + 1);
}
