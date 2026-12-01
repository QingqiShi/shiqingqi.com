import type { Bar } from "../types.ts";
import type { LedgerFill } from "./replay-ledger.ts";

export const TEST_FIXTURES = {
  fill: (
    fill: Pick<
      LedgerFill,
      "symbol" | "side" | "quantity" | "price" | "filledOn"
    > &
      Partial<LedgerFill>,
  ): LedgerFill => ({
    id: `${fill.side}-${fill.symbol}-${fill.filledOn}-${String(fill.quantity)}`,
    fee: 0,
    ...fill,
  }),

  /** A bar whose open, high, low and close are all `close` unless given. */
  bar: (date: string, close: number, prices: Partial<Bar> = {}): Bar => ({
    date,
    open: close,
    high: close,
    low: close,
    close,
    adjClose: close,
    volume: 1_000_000,
    ...prices,
  }),
};
