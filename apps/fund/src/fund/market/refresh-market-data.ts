import type { FundDb } from "#src/db/types.ts";
import { MARKET_TIME_ZONE } from "../guardrails.ts";
import { priceWindowStart } from "../ledger/price-window-start.ts";
import { bookSymbols } from "./book-symbols.ts";
import type { DataFailure } from "./data-failure.ts";
import { ensurePrices } from "./ensure-prices.ts";
import { exchangeDate } from "./exchange-date.ts";
import type { MarketProvider } from "./types.ts";
import { upsertInstruments } from "./upsert-instruments.ts";

export interface RefreshSummary {
  barsAdded: number;
  dividendsAdded: number;
  splitsAdded: number;
  failures: DataFailure[];
}

/**
 * Fetches now the bars, dividends and splits of the sessions since the
 * last fetch, each row stored once and never changed. With no `symbols`,
 * the stocks are the ones the book reads (`bookSymbols`); else `symbols`.
 * One symbol that fails does not stop the others.
 */
export async function refreshMarketData(
  db: FundDb,
  {
    now,
    provider,
    symbols,
  }: {
    now: Date;
    provider: MarketProvider;
    symbols?: readonly string[];
  },
): Promise<RefreshSummary> {
  await upsertInstruments(db);
  const firstMeeting = exchangeDate(now, MARKET_TIME_ZONE);
  const bookStart = new Map(
    (await bookSymbols(db, { firstMeeting, now })).map(({ symbol, since }) => [
      symbol,
      priceWindowStart(since),
    ]),
  );
  const { added, failures } = await ensurePrices(db, {
    provider,
    now,
    force: true,
    wants: (symbols ?? [...bookStart.keys()]).map((symbol) => ({
      symbol,
      from: bookStart.get(symbol),
    })),
  });
  return {
    barsAdded: added.bars,
    dividendsAdded: added.dividends,
    splitsAdded: added.splits,
    failures,
  };
}
