import { runTransaction } from "@tuja/server-db/run-transaction";
import { eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { orders } from "../fund-schema.ts";
import type { ReportLanguage } from "../journal/say-in.ts";
import { sessionEnded } from "../market/session-ended.ts";
import type { Order } from "../types.ts";
import { DeskError } from "./desk-error.ts";
import { deskText, NO_SUCH_ORDER, orderNotOpen } from "./desk-text.ts";
import { markNotFilled } from "./mark-not-filled.ts";

/**
 * Records that an open order did not fill in any session through `through`.
 * Once checked through its last day it expires. The journal entry repeats
 * the plan for an unfilled order, since the PM acts on that plan next.
 */
export async function recordNoFill(
  db: FundDb,
  {
    orderId,
    through,
    language = "zh",
    now = new Date(),
  }: {
    orderId: string;
    through: string;
    language?: ReportLanguage;
    now?: Date;
  },
): Promise<{ status: Order["status"] }> {
  return runTransaction(db, async (tx) => {
    const order = (
      await tx.select().from(orders).where(eq(orders.id, orderId)).for("update")
    ).at(0);
    if (!order) throw new DeskError(404, NO_SUCH_ORDER);
    if (order.status !== "open") throw new DeskError(409, orderNotOpen(order));
    if (through < order.placedFor) {
      throw new DeskError(
        400,
        deskText(({ say, day }) =>
          say(
            `The order starts on ${day(order.placedFor)}; ${day(through)} is before it.`,
            `这笔订单从 ${day(order.placedFor)} 开始，${day(through)} 在那之前。`,
          ),
        ),
      );
    }
    const last = through > order.validUntil ? order.validUntil : through;
    if (!sessionEnded(last, now)) {
      throw new DeskError(
        409,
        deskText(({ say, day }) =>
          say(
            `The session of ${day(last)} is not over yet, so the order can still fill in it. Answer after the close.`,
            `${day(last)} 的交易还没有结束，订单仍可能成交。请收盘后再回答。`,
          ),
        ),
      );
    }
    const marked = await markNotFilled(tx, order, through, { language, now });
    return { status: marked?.status ?? order.status };
  });
}
