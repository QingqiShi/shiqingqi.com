import { runTransaction } from "@tuja/server-db/run-transaction";
import { asc, eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { meetings, orders } from "../fund-schema.ts";
import { exchangeDate } from "../market/exchange-date.ts";
import { orderNow } from "../orders/status-now.ts";
import { requireText } from "../platform-error.ts";
import {
  appendToRecord,
  PLATFORM_SPEAKER,
} from "../record/append-to-record.ts";
import {
  recordUnsolved,
  type UnsolvedSeat,
} from "../record/unsolved-at-end.ts";
import type { ReportLanguage } from "../trade-log/say-in.ts";
import { tradeLogText } from "../trade-log/trade-log-text.ts";
import {
  loadOrderExtras,
  ofMeeting,
  orderInUnitsNow,
} from "../trading/get-orders.ts";
import { MARKET_TIME_ZONE } from "../trading-terms.ts";
import type { Meeting, Order } from "../types.ts";
import { lockOpenMeeting } from "./lock-meeting.ts";

type OrderLine = Pick<
  Order,
  "id" | "symbol" | "side" | "quantity" | "limitPrice" | "validUntil"
>;

export interface ClosedMeeting {
  meeting: Pick<Meeting, "id" | "date" | "status">;
  /** Approved by the risk officer in this meeting, and so live since the sign-off, and not cancelled. */
  live: OrderLine[];
  /** Proposed, in this session or an earlier one, with no sign-off yet: each waits for the risk officer. */
  waiting: OrderLine[];
  /** Vetoed in this meeting. */
  vetoed: OrderLine[];
  /** Orders that were live, of this session or an earlier one, that the PM cancelled in this one. */
  cancelled: OrderLine[];
}

function orderLine(order: Order): OrderLine {
  return {
    id: order.id,
    symbol: order.symbol,
    side: order.side,
    quantity: order.quantity,
    limitPrice: order.limitPrice,
    validUntil: order.validUntil,
  };
}

/**
 * Ends the meeting in one transaction. The decisions took effect when they
 * were made: an approval made its order live, and a veto or a cancellation
 * ended its order, each with its line in the trade log. A proposal with no
 * sign-off stays as it is, and waits for the risk officer in a later
 * session until it is signed, withdrawn or its last day passes. Each seat
 * in `unsolved` goes on the record as an entry of the kind `unsolved`,
 * addressed to that seat, with the runner's reason.
 */
export async function closeMeeting(
  db: FundDb,
  meetingId: string,
  {
    minutes,
    usage = null,
    unsolved = [],
    language = "zh",
    now = new Date(),
  }: {
    /** The portfolio manager's minutes file; null when it wrote none. */
    minutes: string | null;
    usage?: unknown;
    unsolved?: readonly UnsolvedSeat[];
    language?: ReportLanguage;
    now?: Date;
  },
): Promise<ClosedMeeting> {
  const { say } = tradeLogText(language);
  const finalMinutes =
    minutes === null ? null : requireText(minutes, "minutes of the meeting");
  const today = exchangeDate(now, MARKET_TIME_ZONE);
  return runTransaction(db, async (tx) => {
    const meeting = await lockOpenMeeting(tx, meetingId);
    const own = (
      await tx
        .select()
        .from(orders)
        .where(ofMeeting(tx, meetingId, today))
        .orderBy(asc(orders.createdAt))
    ).map((order) => orderNow(order, today));
    const cancelled = await tx
      .select()
      .from(orders)
      .where(eq(orders.cancelInMeetingId, meetingId))
      .orderBy(asc(orders.resolvedAt));
    const extras = await loadOrderExtras(
      tx,
      [...own, ...cancelled].map((order) => order.id),
    );
    const line = (order: Order) => orderLine(orderInUnitsNow(order, extras));

    const result: ClosedMeeting = {
      meeting: { id: meeting.id, date: meeting.date, status: "closed" },
      live: own.filter((order) => order.status === "open").map(line),
      waiting: own.filter((order) => order.status === "proposed").map(line),
      vetoed: own.filter((order) => order.status === "vetoed").map(line),
      cancelled: cancelled.map(line),
    };

    await tx
      .update(meetings)
      .set({
        status: "closed",
        minutes: finalMinutes,
        usage,
        closedAt: now,
        updatedAt: now,
      })
      .where(eq(meetings.id, meetingId));
    await recordUnsolved(tx, meetingId, unsolved);
    await appendToRecord(tx, meetingId, {
      seat: PLATFORM_SPEAKER,
      kind: "closed",
      body: say(
        `The session ended. Live orders: ${String(result.live.length)}. Waiting for the risk officer's sign-off: ${String(result.waiting.length)}. Vetoed: ${String(result.vetoed.length)}. Cancelled: ${String(result.cancelled.length)}.`,
        `本次工作结束。生效订单 ${String(result.live.length)} 笔；等风控签字 ${String(result.waiting.length)} 笔；被否决 ${String(result.vetoed.length)} 笔；撤单 ${String(result.cancelled.length)} 笔。`,
      ),
    });
    return result;
  });
}
