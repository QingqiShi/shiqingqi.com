import {
  balanceDriftRepository,
  type BalanceDrift,
} from "../db/repositories/balance-drift-repository.ts";
import type { FinanceDb } from "../db/types.ts";
import { withHousehold } from "../db/with-household.ts";
import { runServerWrite } from "../sync/run-server-write.ts";

const BATCH = 5000;

/**
 * Checks the account days that the triggers queued for one Household. When
 * an account has a wrong day, recomputes that account from its first wrong
 * day. The check runs without the Household lock, and only a repair takes
 * it. A run checks only the ids queued before it starts, so the rows that a
 * repair queues wait for the next run. A row queued while a batch is being
 * checked has an id the batch did not read, so it stays in the queue. Calls
 * `onDrift` once for each wrong account in a batch.
 */
export async function repairDailyBalances(
  db: FinanceDb,
  householdId: string,
  now: Date,
  onDrift: (drift: BalanceDrift) => void,
) {
  const upToId = await withHousehold(db, householdId, (scope) =>
    balanceDriftRepository.latestId(scope),
  );
  if (upToId === 0) return { checked: 0, drifts: 0 };
  let checked = 0;
  let drifts = 0;
  for (;;) {
    const batch = await withHousehold(
      db,
      householdId,
      async (scope) => {
        const ids = await balanceDriftRepository.nextIds(scope, upToId, BATCH);
        const found = await balanceDriftRepository.findDrift(scope, ids);
        return { ids, found };
      },
      { isolationLevel: "repeatable read", accessMode: "read only" },
    );
    if (batch.ids.length === 0) break;
    if (batch.found.length === 0) {
      await withHousehold(db, householdId, (scope) =>
        balanceDriftRepository.remove(scope, batch.ids),
      );
    } else {
      await runServerWrite(db, householdId, now, async (context) => {
        for (const drift of batch.found) {
          context.touches.account(drift.accountId, drift.day);
        }
        await balanceDriftRepository.remove(context.scope, batch.ids);
      });
      for (const drift of batch.found) onDrift(drift);
    }
    checked += batch.ids.length;
    drifts += batch.found.length;
    if (batch.ids.length < BATCH) break;
  }
  return { checked, drifts };
}
