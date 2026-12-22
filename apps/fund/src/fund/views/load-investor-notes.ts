import { and, count, desc, eq, gt, max, min, sql, type SQL } from "drizzle-orm";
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

/**
 * The notes to the current team or to the former one (`archived`), newest first. A note was delivered at the first
 * session of that team that began after it: the current team never read a
 * note to the former team, and the former team never read one to the current
 * team.
 */
export async function loadInvestorNotes(
  db: FundDb,
  { archived }: { archived: boolean },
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
  const rows = await db
    .select({
      id: investorNotes.id,
      body: investorNotes.body,
      deliveredAt,
    })
    .from(investorNotes)
    .where(eq(investorNotes.archived, archived))
    .orderBy(desc(investorNotes.createdAt), desc(investorNotes.id));
  return rows.map((row) => ({
    id: row.id,
    body: row.body,
    deliveredAt: row.deliveredAt?.toISOString() ?? null,
  }));
}

/** How many notes the user has written, and how many of them wait for the current team's next session. */
export async function countInvestorNotes(
  db: FundDb,
): Promise<{ all: number; waiting: number }> {
  const lastSession = db
    .select({ openedAt: max(teamSessions.openedAt) })
    .from(teamSessions)
    .where(eq(teamSessions.archived, false));
  const [row] = await db
    .select({
      all: count(),
      waiting:
        sql<number>`count(*) filter (where not ${investorNotes.archived} and ${investorNotes.createdAt} >= coalesce((${lastSession}), '-infinity'))`.mapWith(
          Number,
        ),
    })
    .from(investorNotes);
  return row;
}
