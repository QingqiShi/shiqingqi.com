import { asc } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { teamSessions } from "../fund-schema.ts";
import type { TeamSession } from "../types.ts";
import { sessionKeys } from "./session-keys.ts";

/** Every session of the fund in the order they began, each with its name in the runner's files. */
export async function listTeamSessions(db: FundDb): Promise<
  (Pick<
    TeamSession,
    "id" | "date" | "status" | "minutes" | "openedAt" | "archived"
  > & {
    key: string;
  })[]
> {
  const rows = await db
    .select({
      id: teamSessions.id,
      date: teamSessions.date,
      status: teamSessions.status,
      minutes: teamSessions.minutes,
      openedAt: teamSessions.openedAt,
      archived: teamSessions.archived,
    })
    .from(teamSessions)
    .orderBy(asc(teamSessions.openedAt), asc(teamSessions.id));
  const keys = sessionKeys(rows);
  return rows.map((row) => ({ ...row, key: keys.get(row.id) ?? row.date }));
}
