import { and, asc, eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { instruments, orders } from "../fund-schema.ts";

/** A live buy order of a stock that left the universe after the order went live. */
export interface BuyOutsideUniverse {
  id: string;
  symbol: string;
  quantity: number;
  limitPrice: number;
  validUntil: string;
}

/**
 * The live buy orders of stocks that are no longer in the universe. Such an
 * order can still fill, and the program does not cancel it: that is the
 * PM's decision.
 */
export async function loadBuysOutsideUniverse(
  db: FundDb,
): Promise<BuyOutsideUniverse[]> {
  return db
    .select({
      id: orders.id,
      symbol: orders.symbol,
      quantity: orders.quantity,
      limitPrice: orders.limitPrice,
      validUntil: orders.validUntil,
    })
    .from(orders)
    .innerJoin(instruments, eq(instruments.symbol, orders.symbol))
    .where(
      and(
        eq(orders.status, "open"),
        eq(orders.side, "buy"),
        eq(instruments.active, false),
      ),
    )
    .orderBy(asc(orders.placedFor), asc(orders.symbol));
}
