import { and, asc, eq, gt, inArray } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { meetings, recordEntries, seats } from "../fund-schema.ts";
import { loadSessionKey } from "../meetings/session-keys.ts";
import { PlatformError } from "../platform-error.ts";
import type { Meeting, RecordEntry, Seat } from "../types.ts";

/** The record of one session in order, or its entries after the position `after`, with the seats they name. */
export async function readRecord(
  db: FundDb,
  { meetingId, after }: { meetingId: string; after?: number },
): Promise<{
  meeting: Pick<Meeting, "id" | "date" | "status" | "minutes" | "openedAt"> & {
    key: string;
  };
  entries: RecordEntry[];
  seats: Pick<Seat, "id" | "role" | "name">[];
}> {
  const row = (
    await db
      .select({
        id: meetings.id,
        date: meetings.date,
        status: meetings.status,
        minutes: meetings.minutes,
        openedAt: meetings.openedAt,
      })
      .from(meetings)
      .where(eq(meetings.id, meetingId))
  ).at(0);
  if (!row) {
    throw new PlatformError(
      404,
      "unknown_meeting",
      "There is no session with this id. list_meetings gives the ids.",
    );
  }
  const meeting = { ...row, key: await loadSessionKey(db, row) };
  const entries = await recordEntriesOf(db, meeting.id, after);
  const named = [
    ...new Set(entries.flatMap((entry) => [entry.seat, ...entry.toSeats])),
  ];
  const seatsNamed =
    named.length === 0
      ? []
      : await db
          .select({ id: seats.id, role: seats.role, name: seats.name })
          .from(seats)
          .where(inArray(seats.id, named))
          .orderBy(asc(seats.createdAt), asc(seats.id));
  return { meeting, entries, seats: seatsNamed };
}

/** The entries of a session's record in order, those after the position `after` when it is given. */
export function recordEntriesOf(
  db: FundDb,
  meetingId: string,
  after = 0,
): Promise<RecordEntry[]> {
  return db
    .select()
    .from(recordEntries)
    .where(
      and(
        eq(recordEntries.meetingId, meetingId),
        gt(recordEntries.position, after),
      ),
    )
    .orderBy(asc(recordEntries.position));
}
