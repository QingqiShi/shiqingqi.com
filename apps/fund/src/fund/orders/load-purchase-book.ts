import type { FundDb } from "#src/db/types.ts";
import { getBook } from "../book/get-book.ts";
import {
  currentCasesOf,
  mainRisksOf,
} from "../decisions/load-current-cases.ts";
import { addDays } from "../ledger/add-days.ts";
import { loadPurchaseLimit } from "../scoreboard/load-purchase-limit.ts";
import type { OrderBook } from "./check-order.ts";
import type { PurchaseBook } from "./check-purchase.ts";
import { loadOpenOrders } from "./load-order-book.ts";

/**
 * What the purchase checks read on `today`: the net asset value and each
 * holding at the latest close, the purchase limit, the open buys, and the
 * current case and the main risk of `symbols` and of every symbol held or
 * in an open buy. It
 * reads only the database, so a transaction can call it. `openOrders`, when
 * given, are the open orders that the caller has already loaded.
 */
export async function loadPurchaseBook(
  db: FundDb,
  {
    today,
    symbols = [],
    openOrders,
  }: {
    today: string;
    symbols?: readonly string[];
    openOrders?: OrderBook["orders"];
  },
): Promise<PurchaseBook> {
  const book = await getBook(db, { date: addDays(today, 1), asOf: today });
  const limit = await loadPurchaseLimit(db, { today });
  const open = openOrders ?? (await loadOpenOrders(db, today));
  const holdings = book.positions
    .filter((position) => position.quantity > 0)
    .map(({ symbol, quantity, marketValue }) => ({
      symbol,
      quantity,
      value: marketValue,
    }));
  const openBuys = open
    .filter((order) => order.side === "buy" && order.open > 0)
    .map(({ symbol, open: shares, limitPrice }) => ({
      symbol,
      open: shares,
      limitPrice,
    }));
  const named = [
    ...new Set([
      ...symbols,
      ...holdings.map((held) => held.symbol),
      ...openBuys.map((buy) => buy.symbol),
    ]),
  ];
  const cases = await currentCasesOf(db, named);
  const mainRisks = await mainRisksOf(db, named);
  return {
    nav: book.nav,
    limitPct: limit.limitPct,
    cases,
    mainRisks,
    holdings,
    openBuys,
  };
}
