import { runTransaction } from "@tuja/server-db/run-transaction";
import { and, desc, eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { fills, journalEntries, orders } from "../fund-schema.ts";
import { MARKET_TIME_ZONE } from "../guardrails.ts";
import { journalText } from "../journal/journal-text.ts";
import type { ReportLanguage } from "../journal/say-in.ts";
import { checkBook } from "../ledger/check-book.ts";
import { lockBook } from "../ledger/lock-book.ts";
import { addSessions } from "../market/add-sessions.ts";
import { exchangeDate } from "../market/exchange-date.ts";
import { isSession } from "../market/is-session.ts";
import { sessionEnded } from "../market/session-ended.ts";
import type { Order } from "../types.ts";
import { fillForUpdate } from "./edit-fill.ts";
import { entryKey } from "./entry-key.ts";
import { markNotFilled } from "./mark-not-filled.ts";
import { cancelDate } from "./record-fill.ts";
import { rewriteBookLines } from "./rewrite-book-lines.ts";

/** The last session up to `day` whose trading is over at `now`. */
function lastEndedSession(day: string, now: Date): string {
  const session = isSession(day) ? day : addSessions(day, -1);
  return sessionEnded(session, now) ? session : addSessions(session, -1);
}

/**
 * Changes the owner's answer about an order from a fill to "not filled":
 * the fill and its journal line go, and the order is as it was before the
 * fill. Then, as the Desk's answer "not filled" does, it counts as not
 * filled through the last session of its life that is over, and expires
 * when that is its last day. An order that the PM cancelled ends cancelled
 * again.
 */
export async function changeFillToNoFill(
  db: FundDb,
  {
    fillId,
    language = "zh",
    now = new Date(),
  }: { fillId: string; language?: ReportLanguage; now?: Date },
): Promise<void> {
  const today = exchangeDate(now, MARKET_TIME_ZONE);
  await runTransaction(db, async (tx) => {
    await lockBook(tx);
    const { fill, order } = await fillForUpdate(tx, fillId);
    await tx
      .delete(journalEntries)
      .where(eq(journalEntries.entryKey, entryKey.fill(fill.id)));
    await tx.delete(fills).where(eq(fills.id, fill.id));
    const lastMark = (
      await tx
        .select({ date: journalEntries.date })
        .from(journalEntries)
        .where(
          and(
            eq(journalEntries.orderId, order.id),
            eq(journalEntries.kind, "not_filled"),
          ),
        )
        .orderBy(desc(journalEntries.date))
        .limit(1)
    ).at(0);
    const restored: Order = {
      ...order,
      status: "open",
      checkedThrough: lastMark?.date ?? null,
      statusNote: null,
      resolvedAt: null,
    };
    await tx
      .update(orders)
      .set({
        status: restored.status,
        checkedThrough: restored.checkedThrough,
        statusNote: restored.statusNote,
        resolvedAt: restored.resolvedAt,
      })
      .where(eq(orders.id, order.id));

    const cancelledOn = await cancelDate(tx, order);
    const lastLive =
      cancelledOn === null || cancelledOn > order.validUntil
        ? order.validUntil
        : cancelledOn;
    const through = lastEndedSession(lastLive < today ? lastLive : today, now);
    const marked =
      through >= order.placedFor
        ? await markNotFilled(tx, restored, through, { language, now })
        : null;
    if (
      cancelledOn !== null &&
      order.cancelInMeetingId !== null &&
      (marked?.status ?? restored.status) === "open"
    ) {
      await endCancelled(tx, order, order.cancelInMeetingId, {
        date: cancelledOn,
        language,
        now,
      });
    }
    await checkBook(tx);
    await rewriteBookLines(tx, { language, today });
  });
}

/** Ends the order cancelled again, when the PM cancelled it, and the PM's decision in the journal unless it is there. */
async function endCancelled(
  tx: FundDb,
  order: Order,
  meetingId: string,
  {
    date,
    language,
    now,
  }: { date: string; language: ReportLanguage; now: Date },
): Promise<void> {
  const said = (
    await tx
      .select({ createdAt: journalEntries.createdAt })
      .from(journalEntries)
      .where(
        and(
          eq(journalEntries.orderId, order.id),
          eq(journalEntries.kind, "cancel_order"),
        ),
      )
  ).at(0);
  await tx
    .update(orders)
    .set({
      status: "cancelled",
      statusNote: order.cancelReason,
      resolvedAt: said?.createdAt ?? now,
    })
    .where(eq(orders.id, order.id));
  if (said !== undefined) return;
  await tx.insert(journalEntries).values({
    meetingId,
    date,
    symbol: order.symbol,
    kind: "cancel_order",
    orderId: order.id,
    summary: journalText(language).cancelled(order),
    rationale: order.cancelReason ?? "",
  });
}
