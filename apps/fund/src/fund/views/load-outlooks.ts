import "server-only";
import type { FundDb } from "#src/db/types.ts";
import { addDays } from "../ledger/add-days.ts";
import { priceWindowStart } from "../ledger/price-window-start.ts";
import { getCloses } from "../market/get-closes.ts";
import { getSplits } from "../market/get-splits.ts";
import { livePricesOf } from "../market/live-prices-of.ts";
import type { MarketProvider } from "../market/types.ts";
import type { UnstoredPrices } from "../market/unstored-rows.ts";
import { afterFill } from "../orders/after-fill.ts";
import { proposedOn } from "../orders/order-units.ts";
import type { Order } from "../types.ts";
import type { FundState } from "./load-fund-state.ts";
import type { LastClose, OrderOutlook } from "./order-view.ts";

type OutlookOrder = Pick<Order, "symbol" | "placedFor" | "createdAt">;

/**
 * Returns a function that gives an order's outlook (`OrderOutlook`) from the
 * order and its open shares: what the order's remaining shares would mean
 * for the fund. When the database has no close for a stock (the fund only
 * has orders for it, or first bought it today), its last close comes from
 * the source (`livePricesOf`), together with the stock's splits since the
 * order was proposed. A split between the proposal and the close hides the
 * close, because the limit is in the share units of the proposal until the
 * user confirms the split.
 */
export async function loadOutlooks(
  db: FundDb,
  state: Pick<
    FundState,
    "today" | "portfolio" | "splits" | "unconfirmedSplits"
  >,
  orders: readonly OutlookOrder[],
  { provider, now }: { provider: MarketProvider; now: Date },
): Promise<
  (
    order: OutlookOrder & Pick<Order, "side" | "limitPrice">,
    open: number,
  ) => OrderOutlook
> {
  const symbols = [...new Set(orders.map((order) => order.symbol))];
  const before = addDays(state.today, 1);
  const stored = await getCloses(db, symbols, { before, tradingDays: 1 });
  const firstProposed = new Map<string, string>();
  for (const order of orders) {
    if (stored.get(order.symbol)?.length) continue;
    const proposed = proposedOn(order);
    const seen = firstProposed.get(order.symbol);
    if (seen === undefined || proposed < seen) {
      firstProposed.set(order.symbol, proposed);
    }
  }
  const live = livePricesOf(provider);
  const unstored: UnstoredPrices = new Map(
    (
      await Promise.all(
        [...firstProposed].map(
          async ([symbol, proposed]) =>
            [
              symbol,
              await live({
                symbol,
                from: priceWindowStart(proposed),
                now,
              }).catch(() => null),
            ] as const,
        ),
      )
    ).flatMap(([symbol, fetched]) =>
      fetched === null ? [] : [[symbol, fetched] as const],
    ),
  );
  const bars =
    unstored.size === 0
      ? stored
      : await getCloses(db, symbols, { before, tradingDays: 1 }, unstored);
  const dataSplits = await getSplits(db, symbols, { before }, unstored);
  // The close is in different share units from the limit when the stock has an unconfirmed split, when a confirmed split is dated after the close, or when a split in the data, dated after the proposal and on or before the close, is not confirmed.
  const lastClose = (order: OutlookOrder): LastClose | null => {
    const { symbol } = order;
    const bar = bars.get(symbol)?.at(-1);
    if (bar === undefined) return null;
    const proposed = proposedOn(order);
    const confirmed = state.splits.filter((split) => split.symbol === symbol);
    const otherUnits =
      state.unconfirmedSplits.some((split) => split.symbol === symbol) ||
      confirmed.some((split) => split.date > bar.date) ||
      dataSplits.some(
        (split) =>
          split.symbol === symbol &&
          split.date > proposed &&
          split.date <= bar.date &&
          !confirmed.some((done) => done.date === split.date),
      );
    return otherUnits ? null : { price: bar.close, date: bar.date };
  };
  return (order, open) => ({
    last: lastClose(order),
    after: afterFill({ ...order, open }, state.portfolio),
  });
}
