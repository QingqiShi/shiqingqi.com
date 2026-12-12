import { eq, min } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { cashViews, investmentCases } from "../decisions/decisions-schema.ts";
import { cashEntries, fills, spinOffs } from "../fund-schema.ts";
import { BENCHMARK_SYMBOL } from "../trading-terms.ts";

export interface BookSymbol {
  symbol: string;
  /** The first date the book needs the symbol: the database stores its prices from this date. */
  since: string;
}

/**
 * The symbols whose closes the database stores, as a cache for valuing the
 * fund (the user's rule, 2026-12-05) and for tracking the team's cases:
 * - every stock the fund holds or has held, from its first fill (a stock
 *   that was sold completely can still owe a dividend);
 * - both stocks of each spin-off, from the spin-off date;
 * - the benchmark, from the first deposit;
 * - every stock that has an investment case, from the date of the price
 *   that its first case was written at, so that a stock the team passed on
 *   is tracked; and the benchmark from the earliest such date or the
 *   earliest cash view, to compare with.
 * A stock that has only orders is not stored: its order sheet reads its
 * last close from the source (`livePricesOf`).
 */
export async function bookSymbols(db: FundDb): Promise<BookSymbol[]> {
  const since = new Map<string, string>();
  const need = (symbol: string, date: string) => {
    const seen = since.get(symbol);
    if (seen === undefined || date < seen) since.set(symbol, date);
  };
  for (const row of await db
    .select({ symbol: fills.symbol, date: min(fills.filledOn) })
    .from(fills)
    .groupBy(fills.symbol)) {
    if (row.date !== null) need(row.symbol, row.date);
  }
  for (const row of await db.select().from(spinOffs)) {
    need(row.parentSymbol, row.date);
    need(row.newSymbol, row.date);
  }
  const started = (
    await db
      .select({ date: min(cashEntries.date) })
      .from(cashEntries)
      .where(eq(cashEntries.kind, "deposit"))
  ).at(0)?.date;
  if (started) need(BENCHMARK_SYMBOL, started);
  for (const row of await db
    .select({
      symbol: investmentCases.symbol,
      date: min(investmentCases.priceDate),
    })
    .from(investmentCases)
    .groupBy(investmentCases.symbol)) {
    if (row.date === null) continue;
    need(row.symbol, row.date);
    need(BENCHMARK_SYMBOL, row.date);
  }
  const firstCashView = (
    await db.select({ date: min(cashViews.benchmarkCloseDate) }).from(cashViews)
  ).at(0)?.date;
  if (firstCashView) need(BENCHMARK_SYMBOL, firstCashView);
  return [...since]
    .map(([symbol, date]) => ({ symbol, since: date }))
    .sort((a, b) => a.symbol.localeCompare(b.symbol));
}

/** For each symbol of `bookSymbols`, the first date from which the database stores its closes. */
export async function storedPriceStarts(
  db: FundDb,
): Promise<Map<string, string>> {
  return new Map(
    (await bookSymbols(db)).map(({ symbol, since }) => [symbol, since]),
  );
}
