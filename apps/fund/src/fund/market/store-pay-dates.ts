import { mapLimited } from "@tuja/concurrency/map-limited";
import { and, eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { dividends } from "../fund-schema.ts";
import { loadWaitingDividends } from "../ledger/load-waiting-dividends.ts";
import { MARKET_TIME_ZONE } from "../trading-terms.ts";
import { dataFailure, type DataFailure } from "./data-failure.ts";
import { exchangeDate } from "./exchange-date.ts";
import type { MarketProvider } from "./types.ts";

const CONCURRENCY = 4;

/**
 * Stores the pay date of each dividend that the fund waits for and that has
 * none yet. The price history has no pay dates, and the source gives only
 * those of a stock's latest dividend, so an older one stays without.
 */
export async function storePayDates(
  db: FundDb,
  {
    now,
    provider,
    symbols,
  }: { now: Date; provider: MarketProvider; symbols?: readonly string[] },
): Promise<DataFailure[]> {
  const waiting = await loadWaitingDividends(db, {
    asOf: exchangeDate(now, MARKET_TIME_ZONE),
  });
  const missing = new Set(
    waiting
      .filter(
        ({ symbol, payDate }) =>
          payDate === undefined &&
          (symbols === undefined || symbols.includes(symbol)),
      )
      .map(({ symbol }) => symbol),
  );
  const failures: DataFailure[] = [];
  await mapLimited([...missing], CONCURRENCY, async (symbol) => {
    try {
      const dates = await provider.latestDividendDates(symbol);
      if (dates === null) return;
      await db
        .update(dividends)
        .set({ payDate: dates.payDate })
        .where(
          and(eq(dividends.symbol, symbol), eq(dividends.exDate, dates.exDate)),
        );
    } catch (error) {
      failures.push(dataFailure(symbol, "payDate", error));
    }
  });
  return failures;
}
