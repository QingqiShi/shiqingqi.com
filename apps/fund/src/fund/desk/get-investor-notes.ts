import { and, count, desc, eq, gte } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { investorNotes } from "./investor-notes-schema.ts";

/** Every note the investor has written to the portfolio manager since the former team, newest first. */
export async function getInvestorNotes(
  db: FundDb,
): Promise<{ id: string; body: string; createdAt: string }[]> {
  const rows = await db
    .select()
    .from(investorNotes)
    .where(eq(investorNotes.archived, false))
    .orderBy(desc(investorNotes.createdAt), desc(investorNotes.id));
  return rows.map((row) => ({
    id: row.id,
    body: row.body,
    createdAt: row.createdAt.toISOString(),
  }));
}

/** How many of the notes that `getInvestorNotes` gives were written since `since`; all of them when it is undefined. */
export async function investorNotesSince(
  db: FundDb,
  since: Date | undefined,
): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(investorNotes)
    .where(
      and(
        eq(investorNotes.archived, false),
        since === undefined ? undefined : gte(investorNotes.createdAt, since),
      ),
    );
  return row.n;
}
