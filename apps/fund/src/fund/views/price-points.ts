import type { LedgerSplit } from "../ledger/replay-ledger.ts";
import { splitRatio } from "../orders/order-units.ts";
import type { Close } from "../types.ts";

/** The closes of a stock as traded, oldest first, with the splits that put them in one day's share units. */
export interface PriceLine {
  symbol: string;
  closes: Close[];
  splits: LedgerSplit[];
}

/** A longer line has more closes than a screen has room for. */
const MOST_CLOSES = 250;

/** At most about `MOST_CLOSES` of the closes, evenly spread, with the last one and each close of a date in `kept`. */
export function thinCloses(
  closes: readonly Close[],
  kept: ReadonlySet<string>,
): Close[] {
  const step = Math.ceil(closes.length / MOST_CLOSES);
  const last = closes.length - 1;
  return closes.filter(
    ({ date }, index) => (last - index) % step === 0 || kept.has(date),
  );
}

/** A price of a stock, and the day that it is from. */
export interface PricePoint {
  date: string;
  price: number;
}

/** The closes before the price now, and last that price itself, which can be newer than the last close, all in its share units. */
export function pricePoints(
  { symbol, closes, splits }: PriceLine,
  now: PricePoint,
): PricePoint[] {
  return [
    ...closes
      .filter(({ date }) => date < now.date)
      .map(({ date, close }) => ({
        date,
        price: close / splitRatio(splits, symbol, date, now.date),
      })),
    now,
  ];
}
