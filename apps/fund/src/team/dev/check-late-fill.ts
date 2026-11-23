import { z } from "zod";
import type { PlatformClient } from "../platform-client.ts";
import type { Checks } from "./checks.ts";
import { ownerPosts } from "./owner-sets-back.ts";

const ordersSchema = z.object({
  orders: z.array(
    z.object({
      id: z.string(),
      status: z.string(),
      side: z.enum(["buy", "sell"]),
      quantity: z.number(),
      limitPrice: z.number(),
      placedFor: z.string(),
    }),
  ),
});
const logSchema = z.object({
  entries: z.array(
    z.object({
      orderId: z.string().nullable(),
      kind: z.string(),
      date: z.string(),
    }),
  ),
});

/**
 * A fill that the owner records on the site for a day that the owner first
 * answered "not filled", after the canned days: an open order is answered
 * "not filled" for the last canned day, and then a fill of that day is
 * recorded. The trade log that the PM reads then holds the fill and no line
 * that says the order did not fill on that day.
 */
export async function checkLateFill(
  platform: PlatformClient,
  pmId: string,
  /** The last canned day, whose orders are open. */
  lastDay: string,
  checks: Checks,
): Promise<void> {
  const post = ownerPosts();
  const open = ordersSchema
    .parse(await platform.must("get_orders", {}, pmId))
    .orders.filter(
      ({ status, placedFor }) => status === "open" && placedFor <= lastDay,
    );
  const order = open.find(({ side }) => side === "buy") ?? open.at(0);
  if (order === undefined) {
    checks.check("L. the canned days leave an open order", false);
    return;
  }
  await post(`/api/orders/${order.id}/no-fill`, { through: lastDay }, "/");
  await post(
    `/api/orders/${order.id}/fill`,
    {
      quantity: order.quantity,
      price: order.limitPrice,
      fee: 1,
      filledOn: lastDay,
    },
    "/journal",
  );
  const lines = logSchema
    .parse(await platform.must("get_trade_log", {}, pmId))
    .entries.filter((entry) => entry.orderId === order.id);
  checks.check(
    "L. a fill that the owner records for a day answered as not filled: the trade log holds the fill and no line that says the order did not fill that day",
    lines.some((line) => line.kind === "filled" && line.date === lastDay) &&
      !lines.some(
        (line) =>
          (line.kind === "not_filled" || line.kind === "expired") &&
          line.date >= lastDay,
      ),
    lines.map((line) => `${line.kind} ${line.date}`).join(", "),
  );
}
