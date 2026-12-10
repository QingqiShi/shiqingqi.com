import { runTransaction } from "@tuja/server-db/run-transaction";
import { eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { fills, tradeLogEntries, orders } from "../fund-schema.ts";
import { checkBook } from "../ledger/check-book.ts";
import { lockBook } from "../ledger/lock-book.ts";
import { roundCents } from "../ledger/round-cents.ts";
import { exchangeDate } from "../market/exchange-date.ts";
import type { ReportLanguage } from "../trade-log/say-in.ts";
import { MARKET_TIME_ZONE } from "../trading-terms.ts";
import type { Fill, Order } from "../types.ts";
import { DeskError } from "./desk-error.ts";
import { deskText } from "./desk-text.ts";
import { entryKey } from "./entry-key.ts";
import {
  checkFill,
  fillLine,
  leaveNote,
  settleOrder,
  type FillValues,
} from "./record-fill.ts";
import { rewriteBookLines } from "./rewrite-book-lines.ts";

export const NO_SUCH_FILL = deskText(({ say }) =>
  say("There is no such fill.", "没有这笔成交。"),
);

/** Returns the fill `fillId` and its order, locking both rows (`FOR UPDATE`). Call it inside the caller's transaction. */
export async function fillForUpdate(
  tx: FundDb,
  fillId: string,
): Promise<{ fill: Fill; order: Order }> {
  const fill = (
    await tx.select().from(fills).where(eq(fills.id, fillId)).for("update")
  ).at(0);
  if (!fill) throw new DeskError(404, NO_SUCH_FILL);
  const order = (
    await tx
      .select()
      .from(orders)
      .where(eq(orders.id, fill.orderId))
      .for("update")
  ).at(0);
  if (!order) throw new DeskError(404, NO_SUCH_FILL);
  return { fill, order };
}

/**
 * Changes the shares, price, commission and date of a recorded fill, after
 * the same checks as `recordFill`. The fill keeps its id, the order's status
 * is set again from its fills, and the fill's trade log entry is updated in
 * place. A `note` comes from a form that began as a `recordFill` and then
 * became an edit of this fill.
 */
export async function editFill(
  db: FundDb,
  {
    fillId,
    note,
    language = "zh",
    now = new Date(),
    ...entered
  }: FillValues & {
    fillId: string;
    note?: string;
    language?: ReportLanguage;
    now?: Date;
  },
): Promise<void> {
  const values = { ...entered, fee: roundCents(entered.fee) };
  const today = exchangeDate(now, MARKET_TIME_ZONE);
  await runTransaction(db, async (tx) => {
    await lockBook(tx);
    const { fill, order } = await fillForUpdate(tx, fillId);
    const units = await checkFill(tx, order, values, {
      today,
      editing: fill.id,
    });
    await tx.update(fills).set(values).where(eq(fills.id, fill.id));
    await settleOrder(tx, order, { now });
    await leaveNote(tx, { orderId: order.id, note, now });
    await tx
      .update(tradeLogEntries)
      .set(fillLine(language, order, units, values))
      .where(eq(tradeLogEntries.entryKey, entryKey.fill(fill.id)));
    if (
      values.quantity !== fill.quantity ||
      values.filledOn !== fill.filledOn
    ) {
      await checkBook(tx);
      await rewriteBookLines(tx, { language, today });
    }
  });
}
