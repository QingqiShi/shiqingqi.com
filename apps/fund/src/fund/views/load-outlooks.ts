import "server-only";
import type { FundDb } from "#src/db/types.ts";
import { addDays } from "../ledger/add-days.ts";
import { getBars } from "../market/get-bars.ts";
import { afterFill } from "../orders/after-fill.ts";
import type { Order } from "../types.ts";
import type { FundState } from "./load-fund-state.ts";
import type { LastClose, OrderOutlook } from "./order-view.ts";

/** What the rest of each order of `symbols` means for the fund, as a function of the order and the shares still open. */
export async function loadOutlooks(
  db: FundDb,
  state: Pick<FundState, "today" | "portfolio" | "splits" | "waitingSplits">,
  symbols: readonly string[],
): Promise<
  (
    order: Pick<Order, "side" | "symbol" | "limitPrice">,
    open: number,
  ) => OrderOutlook
> {
  const bars = await getBars(db, [...new Set(symbols)], {
    before: addDays(state.today, 1),
    sessions: 1,
  });
  // A close of before a split, or while a split waits for the owner, is in other share units than the limit.
  const lastClose = (symbol: string): LastClose | null => {
    const bar = bars.get(symbol)?.at(-1);
    if (bar === undefined) return null;
    const otherUnits =
      state.waitingSplits.some((split) => split.symbol === symbol) ||
      state.splits.some(
        (split) => split.symbol === symbol && split.date > bar.date,
      );
    return otherUnits ? null : { price: bar.close, date: bar.date };
  };
  return (order, open) => ({
    last: lastClose(order.symbol),
    after: afterFill({ ...order, open }, state.portfolio),
  });
}
