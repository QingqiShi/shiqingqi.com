import type { FetchedPrices } from "./fetch-prices.ts";

/**
 * By symbol: what a read fetched from the source and did not store. A
 * reader uses these rows for the dates that have no stored row.
 */
export type UnstoredPrices = ReadonlyMap<string, FetchedPrices>;

export const NOTHING_UNSTORED: UnstoredPrices = new Map();

type Stamp = { symbol: string; source: string; fetchedAt: Date };

/** The rows that `pick` takes of the fetches of `symbols`, each with its symbol, source and fetch time. */
export function unstoredRows<T>(
  unstored: UnstoredPrices,
  symbols: readonly string[],
  pick: (fetched: FetchedPrices) => readonly T[],
): (T & Stamp)[] {
  return symbols.flatMap((symbol) => {
    const fetched = unstored.get(symbol);
    if (fetched === undefined) return [];
    const stamp = {
      symbol,
      source: fetched.source,
      fetchedAt: fetched.fetchedAt,
    };
    return pick(fetched).map((row) => ({ ...row, ...stamp }));
  });
}

/** The stored rows, plus each row of `unstored` whose symbol and date have no stored row. */
export function withUnstored<T extends { symbol: string }>(
  stored: readonly T[],
  unstored: readonly T[],
  dateOf: (row: T) => string,
): T[] {
  const key = (row: T) => `${row.symbol}:${dateOf(row)}`;
  const storedKeys = new Set(stored.map(key));
  return [...stored, ...unstored.filter((row) => !storedKeys.has(key(row)))];
}
