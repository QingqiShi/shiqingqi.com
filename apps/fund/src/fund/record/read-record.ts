import { asc, eq, inArray } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { meetings, recordEntries, seats } from "../fund-schema.ts";
import { PlatformError, requireDay } from "../platform-error.ts";
import type { Meeting, RecordEntry, Seat } from "../types.ts";

/** The record of one meeting, by its id or its date, in order, with the seats it names. */
export async function readRecord(
  db: FundDb,
  target: { meetingId: string } | { date: string },
): Promise<{
  meeting: Pick<Meeting, "id" | "date" | "status" | "minutes">;
  entries: RecordEntry[];
  seats: Pick<Seat, "id" | "role" | "name">[];
}> {
  const condition =
    "meetingId" in target
      ? eq(meetings.id, target.meetingId)
      : eq(meetings.date, requireDay(target.date, "date"));
  const meeting = (
    await db
      .select({
        id: meetings.id,
        date: meetings.date,
        status: meetings.status,
        minutes: meetings.minutes,
      })
      .from(meetings)
      .where(condition)
  ).at(0);
  if (!meeting) {
    throw new PlatformError(
      404,
      "unknown_meeting",
      "meetingId" in target
        ? "There is no meeting with this id."
        : `There is no meeting for ${target.date}.`,
    );
  }
  const entries = await db
    .select()
    .from(recordEntries)
    .where(eq(recordEntries.meetingId, meeting.id))
    .orderBy(asc(recordEntries.position));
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
