import { asc } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { meetings } from "../fund-schema.ts";
import type { Meeting } from "../types.ts";

/** Every meeting of the fund, oldest first. */
export async function listMeetings(
  db: FundDb,
): Promise<Pick<Meeting, "id" | "date" | "status" | "minutes">[]> {
  return db
    .select({
      id: meetings.id,
      date: meetings.date,
      status: meetings.status,
      minutes: meetings.minutes,
    })
    .from(meetings)
    .orderBy(asc(meetings.date));
}
