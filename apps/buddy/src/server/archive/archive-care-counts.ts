import { getTableName, sql } from "drizzle-orm";
import { careKeys, readCareCounts } from "../care/care-keys.ts";
import { asArchive } from "../db/as-archive.ts";
import { accounts } from "../db/schema.ts";
import type { BuddyDb } from "../db/types.ts";
import type { BuddyKv } from "../store/types.ts";

const ACCOUNTS_PER_READ = 100;
const TABLE = getTableName(accounts);

type CareCounts = { id: string; watered: number; patted: number };

/** Raises each account's stored counts to `counts`, never lowering one, in one statement. */
async function raiseStoredCounts(db: BuddyDb, counts: readonly CareCounts[]) {
  if (counts.length === 0) return;
  const rows = sql.join(
    counts.map(
      ({ id, watered, patted }) =>
        sql`(${id}::uuid, ${watered}::bigint, ${patted}::bigint)`,
    ),
    sql`, `,
  );
  await asArchive(db, (tx) =>
    tx.execute(sql`
    update ${accounts}
    set page_watered = greatest(${sql.raw(TABLE)}.page_watered, counted.watered),
      page_patted = greatest(${sql.raw(TABLE)}.page_patted, counted.patted)
    from (values ${rows}) as counted (id, watered, patted)
    where ${sql.raw(TABLE)}.id = counted.id`),
  );
}

/**
 * Copies each account's page care counts from Redis into Postgres, keeping the
 * larger of the two counts. When the Redis count is missing or smaller, it adds
 * the difference to it, so a lost Redis count comes back. INCRBY adds to the
 * presses that the care route counts in the meantime, so none of them is lost.
 */
export async function archiveCareCounts(kv: BuddyKv, db: BuddyDb) {
  const stored = await asArchive(db, (tx) =>
    tx
      .select({
        id: accounts.id,
        publicId: accounts.publicId,
        watered: accounts.pageWatered,
        patted: accounts.pagePatted,
      })
      .from(accounts),
  );
  for (let start = 0; start < stored.length; start += ACCOUNTS_PER_READ) {
    const chunk = stored.slice(start, start + ACCOUNTS_PER_READ);
    const counted = await readCareCounts(
      kv,
      chunk.map((account) => account.publicId),
    );
    const raised: CareCounts[] = [];
    const restores: (readonly [string, number])[] = [];
    for (const [index, account] of chunk.entries()) {
      const inRedis = counted[index] ?? { watered: 0, patted: 0 };
      const watered = Math.max(account.watered, inRedis.watered);
      const patted = Math.max(account.patted, inRedis.patted);
      if (watered > account.watered || patted > account.patted) {
        raised.push({ id: account.id, watered, patted });
      }
      const [wateredKey, pattedKey] = careKeys(account.publicId);
      restores.push(
        [wateredKey, watered - inRedis.watered],
        [pattedKey, patted - inRedis.patted],
      );
    }
    await raiseStoredCounts(db, raised);
    await kv.incrementBy(restores);
  }
}
