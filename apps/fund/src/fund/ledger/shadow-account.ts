import type { CashEntry } from "../types.ts";
import { roundCents } from "./round-cents.ts";

export type DepositShares = Partial<Pick<CashEntry, "benchmarkShares">>;

export interface ShadowAccount {
  /** USD: the deposits less the withdrawals. */
  invested: number;
  /** The benchmark's shares; null when a deposit has none recorded. */
  shares: number | null;
}

/**
 * The benchmark's shadow account on `date`, as the user defined it on
 * 2026-12-05. Each deposit up to the date buys the index with the same money
 * at its price at that moment, and a withdrawal sells it. So the account's
 * value on a day is its shares times that day's close. When a deposit has no
 * shares recorded, the shares are null and there is nothing to compare with,
 * instead of a base made up for it.
 */
export function shadowAccount(
  cashEntries: readonly (Pick<CashEntry, "date" | "kind" | "amountUsd"> &
    DepositShares)[],
  date: string,
): ShadowAccount {
  let invested = 0;
  let shares: number | null = 0;
  for (const entry of cashEntries) {
    if (entry.kind !== "deposit" || entry.date > date) continue;
    invested += entry.amountUsd;
    const bought = entry.benchmarkShares;
    shares =
      shares === null || bought === null || bought === undefined
        ? null
        : shares + bought;
  }
  return { invested: roundCents(invested), shares };
}
