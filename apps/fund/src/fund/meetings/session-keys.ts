import { and, count, eq, lt, or } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { meetings } from "../fund-schema.ts";
import type { Meeting } from "../types.ts";

type Keyed = Pick<Meeting, "id" | "date" | "openedAt">;

function keyOf(date: string, ordinal: number): string {
  return ordinal === 1 ? date : `${date}-${String(ordinal)}`;
}

function earlier(a: Keyed, b: Keyed): boolean {
  const at = a.openedAt.getTime() - b.openedAt.getTime();
  return at < 0 || (at === 0 && a.id < b.id);
}

/**
 * The name of each session in the runner's files: its date for the first
 * session of a date, then `<date>-2`, `<date>-3`… in the order they began.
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

/** The name of one session in the runner's files (`sessionKeys`). */
export async function loadSessionKey(
  db: Pick<FundDb, "select">,
  meeting: Keyed,
): Promise<string> {
  const [row] = await db
    .select({ n: count() })
    .from(meetings)
    .where(
      and(
        eq(meetings.date, meeting.date),
        or(
          lt(meetings.openedAt, meeting.openedAt),
          and(
            eq(meetings.openedAt, meeting.openedAt),
            lt(meetings.id, meeting.id),
          ),
        ),
      ),
    );
  return keyOf(meeting.date, row.n + 1);
}
