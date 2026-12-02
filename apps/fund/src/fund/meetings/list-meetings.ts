import { asc } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { meetings } from "../fund-schema.ts";
import type { Meeting } from "../types.ts";
import { sessionKeys } from "./session-keys.ts";

/** Every session of the fund, in the order they began, with its name in the runner's files. */
export async function listMeetings(db: FundDb): Promise<
  (Pick<Meeting, "id" | "date" | "status" | "minutes" | "openedAt"> & {
    key: string;
  })[]
> {
  const rows = await db
    .select({
      id: meetings.id,
      date: meetings.date,
      status: meetings.status,
      minutes: meetings.minutes,
      openedAt: meetings.openedAt,
    })
    .from(meetings)
    .orderBy(asc(meetings.openedAt), asc(meetings.id));
  const keys = sessionKeys(rows);
  return rows.map((row) => ({ ...row, key: keys.get(row.id) ?? row.date }));
}
