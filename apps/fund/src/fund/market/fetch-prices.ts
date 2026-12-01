import { runTransaction } from "@tuja/server-db/run-transaction";
import { sql } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import {
  dailyBars,
  dividends,
  marketCoverage,
  splits,
} from "../fund-schema.ts";
import { endedSessions } from "./ended-sessions.ts";
import { lastEndedSession } from "./last-ended-session.ts";
import type { MarketProvider } from "./types.ts";

export interface PricesAdded {
  bars: number;
  dividends: number;
  splits: number;
}

/**
 * Asks the source for the bars, dividends and splits of `symbol` from
 * `from` up to `now`, stores what is new, and widens its coverage. The
 * fetch always runs up to `now`: the source restates every earlier price
 * for each split up to `now`, but gives only the splits inside the range
 * asked for, and a reader needs those splits to undo the restatement.
 */
export async function fetchPrices(
  db: FundDb,
  provider: MarketProvider,
  { symbol, from, now }: { symbol: string; from: string; now: Date },
): Promise<PricesAdded> {
  const history = await provider.priceHistory(symbol, { from, to: now });
  if (history.quoteCurrency !== "USD") {
    throw new Error(`${symbol} is quoted in ${history.quoteCurrency}, not USD`);
  }
  const fetched = endedSessions(history, { now });
  const stamp = { symbol, source: provider.source, fetchedAt: now };
  const through = lastEndedSession(now);
  return runTransaction(db, async (tx) => {
    const bars =
      fetched.bars.length === 0
        ? []
        : await tx
            .insert(dailyBars)
            .values(fetched.bars.map((bar) => ({ ...bar, ...stamp })))
            .onConflictDoNothing()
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
        fetchedThrough: through,
        fetchedAt: now,
      })
      .onConflictDoUpdate({
        target: marketCoverage.symbol,
        set: {
          fetchedFrom: sql`least(${marketCoverage.fetchedFrom}, excluded.fetched_from)`,
          fetchedThrough: sql`greatest(${marketCoverage.fetchedThrough}, excluded.fetched_through)`,
          fetchedAt: sql`greatest(${marketCoverage.fetchedAt}, excluded.fetched_at)`,
        },
      });
    return {
      bars: bars.length,
      dividends: addedDividends.length,
      splits: addedSplits.length,
    };
  });
}
