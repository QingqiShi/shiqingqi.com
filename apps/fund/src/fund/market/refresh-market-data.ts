import type { FundDb } from "#src/db/types.ts";
import { storedPriceStarts } from "./book-symbols.ts";
import type { DataFailure } from "./data-failure.ts";
import { ensurePrices } from "./ensure-prices.ts";
import type { ReplacesToday } from "./fetch-prices.ts";
import type { MarketProvider } from "./types.ts";
import { upsertInstruments } from "./upsert-instruments.ts";

export interface RefreshSummary {
  barsAdded: number;
  dividendsAdded: number;
  splitsAdded: number;
  failures: DataFailure[];
}

/**
 * Fetches now the bars, dividends and splits of the trading days since the
 * last fetch of what the book reads (`bookSymbols`), or of those of
 * `symbols` that the book reads: each close is final, and replaces a
 * provisional one (`storePrices`). Nothing of
 * another symbol is stored, so there is nothing of it to refresh: a read
 * fetches it from the source each time. One symbol that fails does not
 * stop the others.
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
  return {
    barsAdded: added.bars,
    dividendsAdded: added.dividends,
    splitsAdded: added.splits,
    failures,
  };
}
