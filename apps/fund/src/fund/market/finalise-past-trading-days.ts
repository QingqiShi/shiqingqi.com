import { and, eq, inArray, max } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { dailyBars } from "../fund-schema.ts";
import { MARKET_TIME_ZONE } from "../trading-terms.ts";
import { addTradingDays } from "./add-trading-days.ts";
import {
  ensurePrices,
  type EnsuredPrices,
  type StoreWant,
} from "./ensure-prices.ts";
import { exchangeDate } from "./exchange-date.ts";
import type { MarketProvider } from "./types.ts";

const RETRY_MS = 15 * 60_000;

const tried = new Map<string, number>();

/**
 * For each wanted symbol whose close on the last trading day before today
 * is provisional or missing, fetches that day again and stores it as final.
 * Such a close means that the daily price job has not finished it. When the
 * source does not give that trading day, it is asked again after 15
 * minutes, not on every read.
 */
export async function finalisePastTradingDays(
  db: FundDb,
  {
    provider,
    now,
    wants,
  }: { provider: MarketProvider; now: Date; wants: readonly StoreWant[] },
): Promise<EnsuredPrices | null> {
  const past = addTradingDays(exchangeDate(now, MARKET_TIME_ZONE), -1);
  for (const key of tried.keys()) {
    if (!key.endsWith(`:${past}`)) tried.delete(key);
  }
  const needed = wants.filter((want) => want.from <= past);
  if (needed.length === 0) return null;
  const lastFinal = new Map(
    (
      await db
        .select({ symbol: dailyBars.symbol, date: max(dailyBars.date) })
        .from(dailyBars)
        .where(
          and(
            inArray(
              dailyBars.symbol,
              needed.map((want) => want.symbol),
            ),
            eq(dailyBars.provisional, false),
          ),
        )
        .groupBy(dailyBars.symbol)
    ).map((row) => [row.symbol, row.date]),
  );
  const stale = needed.filter((want) => {
    if ((lastFinal.get(want.symbol) ?? "") >= past) return false;
    const key = `${want.symbol}:${past}`;
    const at = tried.get(key);
    if (at !== undefined && now.getTime() - at < RETRY_MS) return false;
    tried.set(key, now.getTime());
    return true;
  });
  if (stale.length === 0) return null;
  return ensurePrices(db, { provider, now, wants: stale, force: true });
}
