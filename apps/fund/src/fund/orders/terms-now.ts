import { eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { fills } from "../fund-schema.ts";
import { loadConfirmedSplits } from "../ledger/load-confirmed-splits.ts";
import type { Order } from "../types.ts";
import { orderUnits } from "./order-units.ts";

/** The order's quantity and limit price in the current share units (`orderUnits`). */
export async function termsNow(
  tx: FundDb,
  order: Order,
): Promise<Pick<Order, "quantity" | "limitPrice">> {
  const splits = (await loadConfirmedSplits(tx)).filter(
    (split) => split.symbol === order.symbol,
  );
  if (splits.length === 0) {
    return { quantity: order.quantity, limitPrice: order.limitPrice };
  }
  const recorded = await tx
    .select({ quantity: fills.quantity, filledOn: fills.filledOn })
    .from(fills)
    .where(eq(fills.orderId, order.id));
  const { quantity, limitPrice } = orderUnits(order, recorded, splits);
  return { quantity, limitPrice };
}
