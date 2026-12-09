import { desc } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { investorNotes } from "./investor-notes-schema.ts";

/** Every note the investor has written to the portfolio manager, newest first. */
export async function getInvestorNotes(
  db: FundDb,
): Promise<{ id: string; body: string; createdAt: string }[]> {
  const rows = await db
    .select()
    .from(investorNotes)
    .orderBy(desc(investorNotes.createdAt), desc(investorNotes.id));
  return rows.map((row) => ({
    id: row.id,
    body: row.body,
    createdAt: row.createdAt.toISOString(),
  }));
}
