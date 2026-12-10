import { asc, desc, gt } from "drizzle-orm";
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
  /** When the first team session after the note began, as an ISO instant. Null while none has. */
  deliveredAt: string | null;
}

/** The user's latest notes to the portfolio manager, newest first. Each note has the time when the next team session began and told the portfolio manager of it. */
export async function loadInvestorNotes(
  db: FundDb,
): Promise<InvestorNoteView[]> {
  const notes = await db
    .select()
    .from(investorNotes)
    .orderBy(desc(investorNotes.createdAt), desc(investorNotes.id))
    .limit(SHOWN);
  return Promise.all(
    notes.map(async (note) => {
      const next = (
        await db
          .select({ openedAt: teamSessions.openedAt })
          .from(teamSessions)
          .where(gt(teamSessions.openedAt, note.createdAt))
          .orderBy(asc(teamSessions.openedAt))
          .limit(1)
      ).at(0);
      return {
        id: note.id,
        body: note.body,
        deliveredAt: next === undefined ? null : next.openedAt.toISOString(),
      };
    }),
  );
}
