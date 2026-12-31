import { runTransaction } from "@tuja/server-db/run-transaction";
import { sql } from "drizzle-orm";
import { users } from "#src/db/auth-schema.ts";
import type { TripsDb } from "#src/db/types.ts";

export type Transaction = Parameters<Parameters<TripsDb["transaction"]>[0]>[0];

/**
 * Runs queries as `trips_app`, the role that row-level security limits to
 * the rows of this user. The role and the setting end with the transaction,
 * so they cannot leak to another request on a pooled connection. A user whose
 * account is deleted gets what a visitor gets, also in work that started
 * before the deletion.
 */
export function asViewer<T>(
  db: TripsDb,
  userId: string | null,
  run: (tx: Transaction) => Promise<T>,
): Promise<T> {
  return runTransaction(db, async (tx) => {
    await tx.execute(
      sql`select set_config('trips.user_id', coalesce((select ${users.id}::text from ${users} where ${users.id} = nullif(${userId}, '')::uuid and ${users.deletedAt} is null), ''), true), set_config('role', 'trips_app', true)`,
    );
    return run(tx);
  });
}
