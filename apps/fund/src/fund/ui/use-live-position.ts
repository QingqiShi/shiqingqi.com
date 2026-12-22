import { formatPrice } from "../orders/format-price.ts";
import type { LivePosition } from "../views/load-live-valuation.ts";
import type { PositionView } from "../views/position-views.ts";
import { useLiveValuation } from "./live-prices.tsx";

/** The fund's position in a stock at the latest prices; undefined until `LivePrices` has them, and for a stock that the fund does not hold. */
export function useLivePositionOf(symbol: string): LivePosition | undefined {
  return useLiveValuation()?.positions.find(
    (position) => position.symbol === symbol,
  );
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
