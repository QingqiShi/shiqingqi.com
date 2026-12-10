import { inArray } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { fills, orders } from "../fund-schema.ts";
import { derivePortfolio } from "../ledger/derive-portfolio.ts";
import { loadConfirmedSplits } from "../ledger/load-confirmed-splits.ts";
import { loadLedger } from "../ledger/load-ledger.ts";
import { loadUnconfirmedSplits } from "../ledger/load-unconfirmed-splits.ts";
import { getInstruments } from "../market/get-instruments.ts";
import type { Order } from "../types.ts";
import type { OrderBook } from "./check-order.ts";
import { orderUnits } from "./order-units.ts";
import { statusNowIn } from "./status-now.ts";

/**
 * What the hard rules check an order of `side` in `symbol` against on
 * `asOf`: the book as of that day, the instrument of `symbol`, and every
 * order that is open or waits for a sign-off on that day. Each order has its
 * quantity, limit price and open shares in the current share units, after
 * its fills so far.
 */
export async function loadOrderBook(
  tx: FundDb,
  { asOf, side, symbol }: { asOf: string; side: Order["side"]; symbol: string },
): Promise<OrderBook> {
  const book = derivePortfolio({ ...(await loadLedger(tx)), asOf });
  const live = await tx
    .select()
    .from(orders)
    .where(statusNowIn(["open", "proposed"], asOf));
  const fillRows =
    live.length === 0
      ? []
      : await tx
          .select({
            orderId: fills.orderId,
            quantity: fills.quantity,
            filledOn: fills.filledOn,
          })
          .from(fills)
          .where(
            inArray(
              fills.orderId,
              live.map((order) => order.id),
            ),
          );
  const splits = await loadConfirmedSplits(tx);
  return {
    cash: book.cash,
    positions: book.positions,
    instruments: await getInstruments(tx, { symbols: [symbol] }),
    unconfirmedSplits:
      side === "sell" ? await loadUnconfirmedSplits(tx, { asOf }) : [],
    orders: live.map((order) => {
      const units = orderUnits(
        order,
        fillRows.filter((fill) => fill.orderId === order.id),
        splits,
      );
      return {
        ...order,
        quantity: units.quantity,
        limitPrice: units.limitPrice,
        open: units.open,
      };
    }),
  };
}
