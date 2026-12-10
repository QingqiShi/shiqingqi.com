import { sql } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";

/**
 * Lets only one of the user's entries run at a time, until the transaction
 * `tx` ends. Each entry checks the book before it writes. Two entries that
 * run at once could each pass its check and then break the other one. For
 * example, one entry sells shares while another changes their buy to "not
 * filled", and the book can no longer be replayed.
 */
export async function lockBook(tx: FundDb): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(7366, 1)`);
}
