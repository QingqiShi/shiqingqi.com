import { and, desc, eq, gt, isNotNull, lt, notExists } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { teamSessions } from "../fund-schema.ts";
import { investorNotes } from "./investor-notes-schema.ts";

/**
 * The investor's notes for the team session `teamSessionId`, or for the next
 * one when it is null, newest first. A note is for the first session that
 * begins after it. When that session stopped before the portfolio manager
 * wrote its summary, the next session gets the note again. Notes to the
 * former team are left out.
 */
export async function getInvestorNotes(
  db: FundDb,
  teamSessionId: string | null,
): Promise<{ id: string; body: string; createdAt: string }[]> {
  const beforeThisSession =
    teamSessionId === null
      ? undefined
      : lt(
          teamSessions.openedAt,
          db
            .select({ openedAt: teamSessions.openedAt })
            .from(teamSessions)
            .where(eq(teamSessions.id, teamSessionId)),
        );
  const rows = await db
    .select()
    .from(investorNotes)
    .where(
      and(
        eq(investorNotes.archived, false),
        notExists(
          db
            .select({ id: teamSessions.id })
            .from(teamSessions)
            .where(
              and(
                gt(teamSessions.openedAt, investorNotes.createdAt),
                eq(teamSessions.status, "closed"),
                isNotNull(teamSessions.minutes),
                beforeThisSession,
              ),
            ),
        ),
      ),
    )
    .orderBy(desc(investorNotes.createdAt), desc(investorNotes.id));
  return rows.map((row) => ({
    id: row.id,
    body: row.body,
    createdAt: row.createdAt.toISOString(),
  }));
}
