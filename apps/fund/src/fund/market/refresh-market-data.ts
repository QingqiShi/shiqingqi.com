import type { FundDb } from "#src/db/types.ts";
import { storedPriceStarts } from "./book-symbols.ts";
import type { DataFailure } from "./data-failure.ts";
import { ensurePrices } from "./ensure-prices.ts";
import type { ReplacesToday } from "./fetch-prices.ts";
import { storePayDates } from "./store-pay-dates.ts";
import type { MarketProvider } from "./types.ts";
import { upsertInstruments } from "./upsert-instruments.ts";

export interface RefreshSummary {
  barsAdded: number;
  dividendsAdded: number;
  splitsAdded: number;
  failures: DataFailure[];
}

/**
 * Fetches the bars, dividends and splits of the trading days since the
 * last fetch, for each symbol that the book reads (`bookSymbols`), or only
 * for those of `symbols` that the book reads. Each close it stores is final
 * and replaces a provisional one (`storePrices`). Nothing is stored for
 * other symbols, so there is nothing to refresh: a read fetches them from
 * the source each time. It then fetches the pay dates of the dividends that
 * the fund waits for (`storePayDates`). When one symbol fails, the others
 * still run.
 */
export async function refreshMarketData(
  db: FundDb,
  {
    now,
    provider,
    symbols,
    replacesToday,
  }: {
    now: Date;
    provider: MarketProvider;
    symbols?: readonly string[];
  } & ReplacesToday,
): Promise<RefreshSummary> {
  await upsertInstruments(db);
  const starts = await storedPriceStarts(db);
  const { added, failures } = await ensurePrices(db, {
    provider,
    now,
    force: true,
    replacesToday,
    wants: [...starts]
      .filter(([symbol]) => symbols === undefined || symbols.includes(symbol))
      .map(([symbol, from]) => ({ symbol, from })),
  });
  const payDateFailures = await storePayDates(db, { now, provider, symbols });
  return {
    barsAdded: added.bars,
    dividendsAdded: added.dividends,
    splitsAdded: added.splits,
    failures: [...failures, ...payDateFailures],
  };
}
