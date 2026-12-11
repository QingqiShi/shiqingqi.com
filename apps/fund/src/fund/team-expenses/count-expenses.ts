import { count } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { teamExpenses } from "./team-expenses-schema.ts";

/** How many expense rows are booked. It changes when the runner books new ones, because a row is never deleted. */
export async function countExpenses(db: FundDb): Promise<number> {
  const [row] = await db.select({ n: count() }).from(teamExpenses);
  return row.n;
}
