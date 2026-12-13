import { and, count, desc, eq, gt, min, sql, type SQL } from "drizzle-orm";
import "server-only";
import type { FundDb } from "#src/db/types.ts";
import { investorNotes } from "../desk/investor-notes-schema.ts";
import { teamSessions } from "../fund-schema.ts";

/** How many of the latest notes the Desk shows. */
const SHOWN = 5;

/** A note the user wrote to the portfolio manager, as the Desk shows it. */
export interface InvestorNoteView {
  id: string;
  body: string;
  /** When the first session of the note's own team began after the note, as an ISO instant. Null while none has. */
  deliveredAt: string | null;
}

/**
 * The notes of one team, newest first. A note was delivered at the first
 * session of that team that began after it: the current team never read a
 * note to the former team, and the former team never read one to the current
 * team.
 */
async function notesOfTeam(
  db: FundDb,
  archived: boolean,
  limit?: number,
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
  const query = db
    .select({
      id: investorNotes.id,
      body: investorNotes.body,
      deliveredAt,
    })
    .from(investorNotes)
    .where(eq(investorNotes.archived, archived))
    .orderBy(desc(investorNotes.createdAt), desc(investorNotes.id));
  const rows = await (limit === undefined ? query : query.limit(limit));
  return rows.map((row) => ({
    id: row.id,
    body: row.body,
    deliveredAt: row.deliveredAt?.toISOString() ?? null,
  }));
}

/** The Desk's notes: the latest notes to the current portfolio manager, and how many notes went to the former team. */
export async function loadInvestorNotes(db: FundDb): Promise<{
  notes: InvestorNoteView[];
  formerTeamNotes: number;
}> {
  const [notes, [former]] = await Promise.all([
    notesOfTeam(db, false, SHOWN),
    db
      .select({ n: count() })
      .from(investorNotes)
      .where(eq(investorNotes.archived, true)),
  ]);
  return { notes, formerTeamNotes: former.n };
}

/** Every note the user wrote to the former team, newest first. */
export function loadFormerTeamNotes(db: FundDb): Promise<InvestorNoteView[]> {
  return notesOfTeam(db, true);
}
