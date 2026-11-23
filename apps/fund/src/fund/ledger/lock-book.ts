import { sql } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";

/**
 * Makes the owner's entries run one at a time, until the transaction `tx`
 * ends. Each of them checks the book before it writes, and two at the same
 * moment would each pass a check that the other one breaks: a sale of
 * shares whose buy is changed to "not filled" at that moment leaves a book
 * that cannot be replayed.
 */
export async function lockBook(tx: FundDb): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(7366, 1)`);
}
