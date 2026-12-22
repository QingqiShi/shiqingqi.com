import { formatPrice } from "../orders/format-price.ts";
import type { Close } from "../types.ts";
import type { LivePosition } from "../views/load-live-valuation.ts";
import type { PositionView } from "../views/position-views.ts";
import type { PricePoint } from "../views/price-points.ts";
import { useLiveValuation } from "./live-prices.tsx";

/** The fund's position in a stock at the latest prices; undefined until `LivePrices` has them, and for a stock that the fund does not hold. */
export function useLivePositionOf(symbol: string): LivePosition | undefined {
  return useLiveValuation()?.positions.find(
    (position) => position.symbol === symbol,
  );
}

/** The latest price of a stock that `LivePrices` has, which is only one that the fund holds, else its last close. */
export function usePriceNow(
  symbol: string,
  latestClose: Close | null,
): PricePoint | null {
  const live = useLivePositionOf(symbol);
  if (live !== undefined && live.price !== null && live.priceDate !== null) {
    return { price: live.price, date: live.priceDate };
  }
  return latestClose === null
    ? null
    : { price: latestClose.close, date: latestClose.date };
}

/** A position at the closes until `LivePrices` has the latest prices, then at those. */
export function useLivePosition(position: PositionView): PositionView {
  const latest = useLivePositionOf(position.symbol);
  if (latest === undefined) return position;
  const { price, value, weightPct, pnl, pnlPct } = latest;
  return {
    ...position,
    lastText: price === null ? position.lastText : formatPrice(price),
    value,
    weightPct,
    pnl,
    pnlPct,
  };
}
