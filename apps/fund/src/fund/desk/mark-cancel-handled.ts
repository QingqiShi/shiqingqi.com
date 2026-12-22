import { and, eq, isNull } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { orders } from "../fund-schema.ts";
import { DeskError } from "./desk-error.ts";
import { deskText, NO_SUCH_ORDER } from "./desk-text.ts";

/** Stores the user's word that an order the PM cancelled after it opened needs nothing more at the broker, so that the home page stops asking the user to cancel it there. */
export async function markCancelHandled(
  db: FundDb,
  { orderId, now = new Date() }: { orderId: string; now?: Date },
): Promise<void> {
  const order = (
    await db
      .select({
        status: orders.status,
        cancelInTeamSessionId: orders.cancelInTeamSessionId,
      })
      .from(orders)
      .where(eq(orders.id, orderId))
  ).at(0);
  if (!order) throw new DeskError(404, NO_SUCH_ORDER);
  if (order.status !== "cancelled" || order.cancelInTeamSessionId === null) {
    throw new DeskError(
      409,
      deskText(({ say }) =>
        say(
          "The portfolio manager did not cancel this order after it opened.",
          "这笔订单不是生效后被基金经理撤掉的。",
        ),
      ),
    );
  }
  await db
    .update(orders)
    .set({ cancelHandledAt: now })
    .where(and(eq(orders.id, orderId), isNull(orders.cancelHandledAt)));
}
