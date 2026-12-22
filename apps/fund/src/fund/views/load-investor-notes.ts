import { and, desc, eq, gt, min, sql, type SQL } from "drizzle-orm";
import "server-only";
import type { FundDb } from "#src/db/types.ts";
import { investorNotes } from "../desk/investor-notes-schema.ts";
import { teamSessions } from "../fund-schema.ts";

/** A note the user wrote to the portfolio manager. */
export interface InvestorNoteView {
  id: string;
  body: string;
  /** When the first session of the note's own team began after the note, as an ISO instant. Null while none has. */
  deliveredAt: string | null;
}

/** More of a note than the 4 lines of a `NoteBubble` can show, also when they hold the narrowest letters. */
export const NOTE_BUBBLE_CHARS = 1_000;

/**
 * The notes to the current team or to the former one (`archived`), newest first. A note was delivered at the first
 * session of that team that began after it: the current team never read a
 * note to the former team, and the former team never read one to the current
 * team.
 */
export async function loadInvestorNotes(
  db: FundDb,
  {
    archived,
    sessions,
    chars,
  }: {
    archived: boolean;
    /** Leaves out the notes that were delivered before the team's latest `sessions` sessions. */
    sessions?: number;
    /** Reads no more than this much of each note. */
    chars?: number;
  },
): Promise<InvestorNoteView[]> {
  const delivery = db
    .select({ openedAt: min(teamSessions.openedAt) })
    .from(teamSessions)
    .where(
      and(
        gt(teamSessions.openedAt, investorNotes.createdAt),
        eq(teamSessions.archived, investorNotes.archived),
      ),
    );
  const deliveredAt: SQL<Date | null> = sql`(${delivery})`.mapWith(
    teamSessions.openedAt,
  );
  const oldest =
    sessions === undefined
      ? null
      : db
          .select({ openedAt: teamSessions.openedAt })
          .from(teamSessions)
          .where(eq(teamSessions.archived, archived))
          .orderBy(desc(teamSessions.openedAt), desc(teamSessions.id))
          .offset(sessions - 1)
          .limit(1);
  const rows = await db
    .select({
      id: investorNotes.id,
      body:
        chars === undefined
          ? investorNotes.body
          : sql<string>`left(${investorNotes.body}, ${chars})`,
      deliveredAt,
    })
    .from(investorNotes)
    .where(
      and(
        eq(investorNotes.archived, archived),
        oldest === null
          ? undefined
          : sql`coalesce(${deliveredAt}, 'infinity') >= coalesce((${oldest}), '-infinity')`,
      ),
    )
    .orderBy(desc(investorNotes.createdAt), desc(investorNotes.id));
  return rows.map((row) => ({
    id: row.id,
    body: row.body,
    deliveredAt: row.deliveredAt?.toISOString() ?? null,
  }));
}

/** How many notes the user has written, to either team. */
export function countInvestorNotes(db: FundDb): Promise<number> {
  return db.$count(investorNotes);
}
