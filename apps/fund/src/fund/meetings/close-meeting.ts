import { runTransaction } from "@tuja/server-db/run-transaction";
import { asc, eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { meetings, orders } from "../fund-schema.ts";
import { journalText } from "../journal/journal-text.ts";
import type { ReportLanguage } from "../journal/say-in.ts";
import { requireText } from "../platform-error.ts";
import {
  appendToRecord,
  PLATFORM_SPEAKER,
} from "../record/append-to-record.ts";
import type { Meeting, Order } from "../types.ts";
import { lockOpenMeeting } from "./lock-meeting.ts";

type OrderLine = Pick<
  Order,
  "id" | "symbol" | "side" | "quantity" | "limitPrice" | "validUntil"
>;

export interface ClosedMeeting {
  meeting: Pick<Meeting, "id" | "date" | "status">;
  /** Approved by the risk officer, and so live since the sign-off, and not cancelled. */
  live: OrderLine[];
  /** Proposed with no sign-off. */
  dropped: OrderLine[];
  vetoed: OrderLine[];
  /** Orders that were live, of this meeting or an earlier one, that the PM cancelled in this one. */
  cancelled: OrderLine[];
}

/** A seat whose model session kept failing and was still down when the day closed, as the runner says. */
export interface UnsolvedSeat {
  seatId: string;
  reason: string;
}

function line(order: Order): OrderLine {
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
 * Ends the meeting in one transaction: each proposal with no sign-off is
 * dropped. The other decisions took effect when they were made: an
 * approval made its order live, and a veto or a cancellation ended its
 * order, each with its line in the trade log. Each seat in `unsolved` goes on the record as an entry of the
 * kind `unsolved`, addressed to that seat, with the runner's reason.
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
  const { say } = journalText(language);
  const finalMinutes =
    minutes === null ? null : requireText(minutes, "minutes of the meeting");
  return runTransaction(db, async (tx) => {
    const meeting = await lockOpenMeeting(tx, meetingId);
    const own = await tx
      .select()
      .from(orders)
      .where(eq(orders.meetingId, meetingId))
      .orderBy(asc(orders.createdAt))
      .for("update");
    const cancelled = await tx
      .select()
      .from(orders)
      .where(eq(orders.cancelInMeetingId, meetingId))
      .orderBy(asc(orders.resolvedAt));

    const result: ClosedMeeting = {
      meeting: { id: meeting.id, date: meeting.date, status: "closed" },
      live: own.filter((order) => order.status === "open").map(line),
      dropped: [],
      vetoed: own.filter((order) => order.status === "vetoed").map(line),
      cancelled: cancelled.map(line),
    };
    for (const order of own) {
      if (order.status !== "proposed" || order.signedBy !== null) continue;
      await tx
        .update(orders)
        .set({
          status: "dropped",
          resolvedAt: now,
          statusNote: say(
            "Dropped: the risk officer had not signed it by the end of the day.",
            "已放弃：当天结束时风控没有签字。",
          ),
        })
        .where(eq(orders.id, order.id));
      result.dropped.push(line(order));
    }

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
    for (const seat of unsolved) {
      await appendToRecord(tx, meetingId, {
        seat: PLATFORM_SPEAKER,
        kind: "unsolved",
        toSeats: [seat.seatId],
        body: seat.reason,
      });
    }
    await appendToRecord(tx, meetingId, {
      seat: PLATFORM_SPEAKER,
      kind: "closed",
      body: say(
        `The day ended. Live orders: ${String(result.live.length)}. Dropped without a sign-off: ${String(result.dropped.length)}. Vetoed: ${String(result.vetoed.length)}. Cancelled: ${String(result.cancelled.length)}.`,
        `当天结束。生效订单 ${String(result.live.length)} 笔；未签字放弃 ${String(result.dropped.length)} 笔；被否决 ${String(result.vetoed.length)} 笔；撤单 ${String(result.cancelled.length)} 笔。`,
      ),
    });
    return result;
  });
}
