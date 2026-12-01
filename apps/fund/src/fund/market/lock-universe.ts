import { sql } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";

/** Makes the writers of the universe run one at a time, until the transaction `tx` ends. */
export async function lockUniverse(tx: FundDb): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(7366, 2)`);
}
