import { addDays } from "../domain/dates/add-days.ts";
import { MATCH_DAY_WINDOW } from "../reconciliation/plan-bank-matches.ts";

/** How many days an In transit Entry can wait for a bank transaction to settle it before a person should look: the match window plus 2 days. */
const STALE_IN_TRANSIT_DAYS = MATCH_DAY_WINDOW + 2;

/**
 * Whether a Transaction is in Review: `needsReview` is set, or it has an
 * Entry on In transit dated more than `STALE_IN_TRANSIT_DAYS` days before
 * `today`. In the second case no bank transaction settled the Entry, so a
 * person must say where the money went. Settling the Entry or choosing its
 * account takes the Transaction out of Review, unless `needsReview` is also
 * set.
 */
export function isInReview(
  transaction: { needsReview: boolean },
  entries: readonly { accountId: string; date: string }[],
  accountById: ReadonlyMap<string, { isSystem: boolean }>,
  today: string,
): boolean {
  if (transaction.needsReview) return true;
  const staleBefore = addDays(today, -STALE_IN_TRANSIT_DAYS);
  return entries.some(
    (entry) =>
      entry.date < staleBefore &&
      accountById.get(entry.accountId)?.isSystem === true,
  );
}
