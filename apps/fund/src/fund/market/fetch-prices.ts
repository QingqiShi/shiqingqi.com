import { runTransaction } from "@tuja/server-db/run-transaction";
import { sql } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import {
  dailyBars,
  dividends,
  marketCoverage,
  splits,
} from "../fund-schema.ts";
import { MARKET_TIME_ZONE } from "../trading-terms.ts";
import {
  endedTradingDays,
  type EndedTradingDays,
} from "./ended-trading-days.ts";
import { exchangeDate } from "./exchange-date.ts";
import { lastEndedTradingDay } from "./last-ended-trading-day.ts";
import { splitFactor } from "./split-factor.ts";
import type { MarketProvider } from "./types.ts";
import { UnusablePricesError } from "./unusable-prices-error.ts";

export interface PricesAdded {
  bars: number;
  dividends: number;
  splits: number;
}

/** What the source gave for one symbol from `from` up to `fetchedAt`, as rows that are not stored yet. `from` is the date where the coverage of the rows starts. */
export interface FetchedPrices extends EndedTradingDays {
  symbol: string;
  from: string;
  source: string;
  fetchedAt: Date;
  /** The stored coverage ends before `from`. Storing these rows then replaces the coverage, instead of claiming the dates between. */
  replacesCoverage: boolean;
}

/**
 * Where a fetch starts, and whether its coverage replaces the stored
 * coverage (`fetchStart`). `keepFrom` is the first date that the fetch
 * keeps: a fetch of the recent trading days starts a week before the last
 * bar, but keeps no row before `keepFrom`.
 */
export interface FetchStart {
  from: string;
  replacesCoverage: boolean;
  keepFrom?: string;
}

/**
 * Asks the source for the bars, dividends and splits of `symbol` from
 * `from` up to `now`, and stores nothing. The fetch always runs up to
 * `now`, because the source restates every earlier price for each split up
 * to `now` but gives only the splits inside the range it was asked for,
 * and a reader needs those splits to undo the restatement.
 */
export async function fetchHistory(
  provider: MarketProvider,
  {
    symbol,
    from,
    now,
    replacesCoverage = false,
    keepFrom = from,
  }: { symbol: string; now: Date } & Pick<FetchStart, "from"> &
    Partial<Pick<FetchStart, "replacesCoverage" | "keepFrom">>,
): Promise<FetchedPrices> {
  const history = await provider.priceHistory(symbol, { from, to: now });
  if (history.quoteCurrency !== "USD") {
    throw new UnusablePricesError(
      symbol,
      `${symbol} is quoted in ${history.quoteCurrency}, but the server only uses prices in USD.`,
    );
  }
  const { bars, dividends, splits } = endedTradingDays(history, { now });
  return {
    bars: bars.filter((bar) => bar.date >= keepFrom),
    dividends: dividends.filter((row) => row.exDate >= keepFrom),
    splits: splits.filter((row) => row.date >= keepFrom),
    symbol,
    from: from > keepFrom ? from : keepFrom,
    source: provider.source,
    fetchedAt: now,
    replacesCoverage,
  };
}

/** Whether a fetch's close for today replaces today's close when that is already final. Only the daily price job sets it, and it runs hours after the market closes: in the minutes after the close, the final close is the last trade, and the official close may differ from it. */
export interface ReplacesToday {
  replacesToday?: boolean;
}

/**
 * Stores what is new in a fetch, and widens the symbol's coverage to the
 * range that the fetch asked for. It stores the close of each bar as
 * traded on its date: the fetch has every split after that date, because
 * each fetch runs up to its own time. Every close it stores is final,
 * because a fetch has only trading days that have ended
 * (`endedTradingDays`). A stored close is replaced when it is provisional,
 * or when it is final, dated today and `replacesToday` is set. A write that
 * changes nothing is not counted.
 */
export async function storePrices(
  tx: FundDb,
  fetched: FetchedPrices,
  { replacesToday = false }: ReplacesToday = {},
): Promise<PricesAdded> {
  const { symbol, from, source, fetchedAt, replacesCoverage } = fetched;
  const stamp = { symbol, source, fetchedAt };
  const fetchedOn = exchangeDate(fetchedAt, MARKET_TIME_ZONE);
  const replaceable = replacesToday
    ? sql`(${dailyBars.provisional} or ${dailyBars.date} = ${fetchedOn})`
    : sql`${dailyBars.provisional}`;
  const bars =
    fetched.bars.length === 0
      ? []
      : await tx
          .insert(dailyBars)
          .values(
            fetched.bars.map((bar) => ({
              symbol,
              date: bar.date,
              close:
                bar.close * splitFactor(bar.date, fetchedOn, fetched.splits),
              provisional: false,
            })),
          )
          .onConflictDoUpdate({
            target: [dailyBars.symbol, dailyBars.date],
            set: {
              close: sql`excluded.close`,
              provisional: sql`excluded.provisional`,
            },
            setWhere: sql`${replaceable} and (${dailyBars.close} <> excluded.close or ${dailyBars.provisional})`,
          })
          .returning({ date: dailyBars.date });
  const addedDividends =
    fetched.dividends.length === 0
      ? []
      : await tx
          .insert(dividends)
          .values(fetched.dividends.map((row) => ({ ...row, ...stamp })))
          .onConflictDoNothing()
          .returning({ exDate: dividends.exDate });
  const addedSplits =
    fetched.splits.length === 0
      ? []
      : await tx
          .insert(splits)
          .values(fetched.splits.map((row) => ({ ...row, ...stamp })))
          .onConflictDoNothing()
          .returning({ date: splits.date });
  await tx
    .insert(marketCoverage)
    .values({
      symbol,
      fetchedFrom: from,
      fetchedThrough: lastEndedTradingDay(fetchedAt),
      fetchedAt,
    })
    .onConflictDoUpdate({
      target: marketCoverage.symbol,
      set: {
        fetchedFrom: replacesCoverage
          ? sql`excluded.fetched_from`
          : sql`least(${marketCoverage.fetchedFrom}, excluded.fetched_from)`,
        fetchedThrough: sql`greatest(${marketCoverage.fetchedThrough}, excluded.fetched_through)`,
        fetchedAt: sql`greatest(${marketCoverage.fetchedAt}, excluded.fetched_at)`,
      },
    });
  return {
    bars: bars.length,
    dividends: addedDividends.length,
    splits: addedSplits.length,
  };
}

/** Fetches the prices of `symbol` from `start` up to `now` and stores what is new. */
export async function fetchPrices(
  db: FundDb,
  provider: MarketProvider,
  {
    symbol,
    start,
    now,
    replacesToday,
  }: { symbol: string; start: FetchStart; now: Date } & ReplacesToday,
): Promise<PricesAdded> {
  const fetched = await fetchHistory(provider, { symbol, now, ...start });
  return runTransaction(db, (tx) =>
    storePrices(tx, fetched, { replacesToday }),
  );
}
