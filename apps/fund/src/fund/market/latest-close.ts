import { eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { instruments } from "../fund-schema.ts";
import { addDays } from "../ledger/add-days.ts";
import { priceWindowStart } from "../ledger/price-window-start.ts";
import { ServerError } from "../server-error.ts";
import { MARKET_TIME_ZONE } from "../trading-terms.ts";
import type { Instrument } from "../types.ts";
import { unknownSymbols } from "./ensure-prices.ts";
import { exchangeDate } from "./exchange-date.ts";
import { getCloses } from "./get-closes.ts";
import { livePricesOf } from "./live-prices-of.ts";
import type { MarketProvider } from "./types.ts";

export interface LatestClose {
  /** The instrument to store, when the fund has none for the symbol yet; otherwise null. */
  instrument: Instrument | null;
  close: number;
  date: string;
}

function sourceUnavailable(symbol: string, error: unknown): ServerError {
  return new ServerError(
    502,
    "source_unavailable",
    `The market data source did not answer for ${symbol} (${error instanceof Error ? error.message : String(error)}), and no data for ${symbol} is stored. Try again in a moment.`,
  );
}

/**
 * The latest final close of `symbol`: the stored one, or else the source's
 * (`livePricesOf`), which is not stored. When the fund has no instrument
 * for the symbol yet, it also returns the instrument to store. It denies a
 * symbol that the source does not know or has no price for. Never call it
 * inside a transaction.
 */
export async function latestClose(
  db: FundDb,
  {
    symbol,
    provider,
    now,
  }: { symbol: string; provider: MarketProvider; now: Date },
): Promise<LatestClose> {
  const today = exchangeDate(now, MARKET_TIME_ZONE);
  const known = (
    await db
      .select({ symbol: instruments.symbol })
      .from(instruments)
      .where(eq(instruments.symbol, symbol))
  ).at(0);
  let instrument: Instrument | null = null;
  if (!known) {
    const profile = await provider.profile(symbol).catch((error: unknown) => {
      throw sourceUnavailable(symbol, error);
    });
    if (profile === null) throw unknownSymbols([symbol]);
    instrument = { symbol, kind: "stock", ...profile };
  }
  const range = { before: addDays(today, 1), tradingDays: 1 };
  let bars = (await getCloses(db, [symbol], range)).get(symbol) ?? [];
  if (bars.length === 0) {
    const fetched = await livePricesOf(provider)({
      symbol,
      from: priceWindowStart(today),
      now,
    }).catch((error: unknown) => {
      throw sourceUnavailable(symbol, error);
    });
    if (fetched !== null) {
      bars =
        (
          await getCloses(db, [symbol], range, new Map([[symbol, fetched]]))
        ).get(symbol) ?? [];
    }
  }
  const last = bars.at(-1);
  if (last === undefined) {
    throw new ServerError(
      409,
      "no_price",
      `The market data source gives no price for ${symbol}. Check the symbol: use the Yahoo form, such as BRK-B.`,
    );
  }
  return { instrument, close: last.close, date: last.date };
}
