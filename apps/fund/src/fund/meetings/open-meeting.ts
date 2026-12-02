import { runTransaction } from "@tuja/server-db/run-transaction";
import {
  and,
  asc,
  eq,
  gt,
  inArray,
  isNotNull,
  lt,
  lte,
  notInArray,
  or,
} from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { markNotFilled } from "../desk/mark-not-filled.ts";
import {
  tellOwnerRestores,
  type RestoredFile,
} from "../files/tell-owner-restores.ts";
import {
  journalEntries,
  meetings,
  orders,
  reminders,
  runnerRequests,
  seats,
} from "../fund-schema.ts";
import { FX_SYMBOL } from "../guardrails.ts";
import { journalText } from "../journal/journal-text.ts";
import type { ReportLanguage } from "../journal/say-in.ts";
import { bookStartingDeposit } from "../ledger/book-starting-deposit.ts";
import { loadWaitingSplits } from "../ledger/load-waiting-splits.ts";
import type { WaitingSplit } from "../ledger/waiting-splits.ts";
import { addSessions } from "../market/add-sessions.ts";
import type { DataFailure } from "../market/data-failure.ts";
import { fetchBookPrices } from "../market/fetch-book-prices.ts";
import { sessionEnded } from "../market/session-ended.ts";
import type { MarketProvider } from "../market/types.ts";
import { upsertInstruments } from "../market/upsert-instruments.ts";
import {
  loadBuysOutsideUniverse,
  type BuyOutsideUniverse,
} from "../orders/load-buys-outside-universe.ts";
import { ordersNeedingCheck } from "../orders/orders-needing-check.ts";
import { PlatformError, requireDay } from "../platform-error.ts";
import {
  appendToRecord,
  PLATFORM_SPEAKER,
} from "../record/append-to-record.ts";
import { loadTeam, type TeamMember } from "../seats/load-team.ts";
import { upsertRoster, type RosterSeat } from "../seats/upsert-roster.ts";
import type { CashEntry, Meeting, Order, Reminder } from "../types.ts";
import { notOpenMessage } from "./lock-meeting.ts";

/** How long the answers of runner calls are kept for a resend. */
const KEEP_ANSWERS_MS = 2 * 24 * 60 * 60 * 1000;

export interface OpenedMeeting {
  meeting: Pick<Meeting, "id" | "date" | "status">;
  /** True when the meeting of this date was open or interrupted, and goes on. */
  resumed: boolean;
  /** Booked now, at the first meeting of the fund. */
  deposit: Pick<
    CashEntry,
    "date" | "amountUsd" | "gbpAmount" | "gbpUsd"
  > | null;
  /** Earlier meetings that never closed. Their proposals with no sign-off still wait for the risk officer. */
  abandoned: { id: string; date: string }[];
  /**
   * Open orders with no result recorded for sessions before this date: those
   * sessions now count as not filled, through `through`. An order that is
   * still open is the PM's to keep or to cancel.
   */
  unrecordedOrders: {
    id: string;
    symbol: string;
    side: string;
    through: string;
  }[];
  /** Open orders, and proposals the risk officer never signed, whose last day has passed. */
  expiredOrders: { id: string; symbol: string; side: string }[];
  /** Proposals of earlier days that still wait for the risk officer's sign-off. */
  waitingOrders: (Pick<
    Order,
    "id" | "symbol" | "side" | "quantity" | "limitPrice" | "validUntil"
  > & { proposedOn: string })[];
  /** The reminders due by this date, by the seat they are for. */
  reminders: Record<
    string,
    Pick<Reminder, "id" | "dueOn" | "body" | "createdBy">[]
  >;
  /**
   * Splits of the data on shares the fund held that the owner has not
   * confirmed. Until the owner confirms one, the book counts its shares
   * before the split, but values them at the shares after it.
   */
  waitingSplits: WaitingSplit[];
  /**
   * The prices of the book that the source did not give before the meeting
   * opened: their stored data may be stale or missing. Empty when every
   * fetch worked.
   */
  fetchFailures: DataFailure[];
  /** The files that the owner set back to an earlier version since the team was last told. */
  restoredFiles: RestoredFile[];
  /** The live buy orders of stocks that have left the universe. */
  buysOutsideUniverse: BuyOutsideUniverse[];
  /** The team now: the fixed seats and every analyst who has not been let go. */
  team: TeamMember[];
  /** The analysts who were let go, by id and name. */
  formerAnalysts: { id: string; name: string }[];
}

/**
 * Opens the meeting for the session of `date`, or resumes it, and gives back
 * the team on it. It upserts the roster and the instruments first (`upsertInstruments`), so that the seats can read and refresh
 * data even when the meeting cannot open, and deletes the kept answers of
 * runner calls older than two days. Then it fetches the prices the
 * book reads (`fetchBookPrices`), outside its transaction, so that the
 * meeting sees the splits that the fetch brings. A fetch that fails does
 * not stop the meeting: it is in `fetchFailures`. An open
 * order with sessions before `date` that the owner did not answer for
 * counts as not filled in them, as the owner decided. It does not wait for
 * the owner to confirm a split. A reminder for an analyst who was let go
 * is not delivered.
 */
export async function openMeeting(
  db: FundDb,
  {
    date,
    roster,
    provider,
    language = "zh",
    now = new Date(),
  }: {
    date: string;
    roster: readonly RosterSeat[];
    provider: MarketProvider;
    language?: ReportLanguage;
    now?: Date;
  },
): Promise<OpenedMeeting> {
  requireDay(date, "meeting date");
  const text = journalText(language);
  const { say } = text;
  await upsertRoster(db, roster, now);
  await upsertInstruments(db);
  await db
    .delete(runnerRequests)
    .where(
      lt(runnerRequests.claimedAt, new Date(now.getTime() - KEEP_ANSWERS_MS)),
    );

  const previousSession = addSessions(date, -1);
  if (!sessionEnded(previousSession, now)) {
    throw new PlatformError(
      409,
      "previous_session_not_over",
      `The session of ${previousSession} is not over, so what filled in it is not known yet. Open the meeting for ${date} after that session closes, at 16:00 New York time.`,
    );
  }

  const later = (
    await db
      .select({ date: meetings.date })
      .from(meetings)
      .where(gt(meetings.date, date))
      .orderBy(asc(meetings.date))
      .limit(1)
  ).at(0);
  if (later) {
    throw new PlatformError(
      409,
      "later_meeting_exists",
      `A meeting for ${later.date} exists, which is after ${date}. Meetings go forward in time: open a date on or after ${later.date}.`,
    );
  }
  const sameDate = (
    await db.select().from(meetings).where(eq(meetings.date, date))
  ).at(0);
  if (
    sameDate &&
    (sameDate.status === "closed" || sameDate.status === "abandoned")
  ) {
    throw new PlatformError(
      409,
      `meeting_${sameDate.status}`,
      notOpenMessage(sameDate),
    );
  }

  const { failures: fetchFailures } = await fetchBookPrices(db, {
    provider,
    now,
    firstMeeting: date,
  });

  return runTransaction(db, async (tx) => {
    const existing = (
      await tx
        .select()
        .from(meetings)
        .where(eq(meetings.date, date))
        .for("update")
    ).at(0);
    if (
      existing &&
      existing.status !== "open" &&
      existing.status !== "interrupted"
    ) {
      throw new PlatformError(
        409,
        `meeting_${existing.status}`,
        notOpenMessage(existing),
      );
    }

    const isFirstMeeting =
      (await tx.select({ id: meetings.id }).from(meetings).limit(1)).length ===
      0;
    const deposit = isFirstMeeting
      ? await bookStartingDeposit(tx, date, {
          fetchFailure: fetchFailures.find(
            (failure) => failure.symbol === FX_SYMBOL,
          ),
        })
      : null;

    const stale = await tx
      .select()
      .from(meetings)
      .where(
        and(
          inArray(meetings.status, ["open", "interrupted"]),
          lt(meetings.date, date),
        ),
      )
      .for("update");
    const abandoned: OpenedMeeting["abandoned"] = [];
    for (const old of stale) {
      await tx
        .update(meetings)
        .set({ status: "abandoned", updatedAt: now })
        .where(eq(meetings.id, old.id));
      await appendToRecord(tx, old.id, {
        seat: PLATFORM_SPEAKER,
        kind: "abandoned",
        body: say(
          `Work for this day was never finished, and it was abandoned when work for ${date} began. The orders the risk officer approved stay live; the proposals with no sign-off still wait for the risk officer.`,
          `${date} 的工作已开始，当天没有结束的工作作废。风控批准的订单仍然有效；没有签字的提议继续等风控签字。`,
        ),
      });
      abandoned.push({ id: old.id, date: old.date });
    }

    const openOrders = await tx
      .select()
      .from(orders)
      .where(eq(orders.status, "open"))
      .for("update");
    const unrecordedOrders: OpenedMeeting["unrecordedOrders"] = [];
    for (const { order, through } of ordersNeedingCheck(openOrders, date)) {
      const marked = await markNotFilled(tx, order, through, {
        language,
        now,
        unrecorded: true,
      });
      if (marked === null) continue;
      unrecordedOrders.push({
        id: order.id,
        symbol: order.symbol,
        side: order.side,
        through: marked.checked,
      });
    }

    const unsignedLapsed = await tx
      .update(orders)
      .set({
        status: "expired",
        resolvedAt: now,
        statusNote: text.expiredUnsigned,
      })
      .where(and(eq(orders.status, "proposed"), lt(orders.validUntil, date)))
      .returning();

    const lapsed = await tx
      .select()
      .from(orders)
      .where(
        and(
          eq(orders.status, "open"),
          or(
            lt(orders.validUntil, date),
            lte(orders.validUntil, orders.checkedThrough),
          ),
        ),
      )
      .for("update");
    for (const order of lapsed) {
      await tx
        .update(orders)
        .set({
          status: "expired",
          resolvedAt: now,
          statusNote: text.expiredUnchecked(order.validUntil),
        })
        .where(eq(orders.id, order.id));
      await tx.insert(journalEntries).values({
        meetingId: null,
        date: order.validUntil,
        symbol: order.symbol,
        kind: "expired",
        orderId: order.id,
        summary: text.expired(order),
        rationale: `**${text.unfilledPlan}**\n\n${order.unfilledPlan}`,
      });
    }

    const waitingOrders = await tx
      .select()
      .from(orders)
      .where(and(eq(orders.status, "proposed"), lt(orders.placedFor, date)))
      .orderBy(asc(orders.createdAt));

    const meeting = existing
      ? (
          await tx
            .update(meetings)
            .set({ status: "open", updatedAt: now })
            .where(eq(meetings.id, existing.id))
            .returning()
        )[0]
      : (
          await tx
            .insert(meetings)
            .values({ date, status: "open", openedAt: now, updatedAt: now })
            .returning()
        )[0];

    const dismissed = (
      await tx
        .select({ id: seats.id })
        .from(seats)
        .where(isNotNull(seats.dismissedAt))
    ).map((row) => row.id);
    await tx
      .update(reminders)
      .set({ status: "delivered", deliveredInMeetingId: meeting.id })
      .where(
        and(
          eq(reminders.status, "pending"),
          lte(reminders.dueOn, date),
          dismissed.length > 0
            ? notInArray(reminders.seat, dismissed)
            : undefined,
        ),
      );
    const due = await tx
      .select()
      .from(reminders)
      .where(
        and(
          eq(reminders.status, "delivered"),
          eq(reminders.deliveredInMeetingId, meeting.id),
        ),
      )
      .orderBy(asc(reminders.dueOn), asc(reminders.createdAt));
    const bySeat: OpenedMeeting["reminders"] = {};
    for (const reminder of due) {
      (bySeat[reminder.seat] ??= []).push({
        id: reminder.id,
        dueOn: reminder.dueOn,
        body: reminder.body,
        createdBy: reminder.createdBy,
      });
    }

    await appendToRecord(tx, meeting.id, {
      seat: PLATFORM_SPEAKER,
      kind: existing ? "resumed" : "opened",
      body: existing
        ? say(`Work for ${date} resumed.`, `${date} 的工作继续。`)
        : say(`Work for ${date} began.`, `${date} 的工作开始。`),
    });

    return {
      meeting: { id: meeting.id, date: meeting.date, status: meeting.status },
      resumed: existing !== undefined,
      deposit: deposit && {
        date: deposit.date,
        amountUsd: deposit.amountUsd,
        gbpAmount: deposit.gbpAmount,
        gbpUsd: deposit.gbpUsd,
      },
      abandoned,
      unrecordedOrders,
      expiredOrders: [...unsignedLapsed, ...lapsed].map((order) => ({
        id: order.id,
        symbol: order.symbol,
        side: order.side,
      })),
      waitingOrders: waitingOrders.map((order) => ({
        id: order.id,
        symbol: order.symbol,
        side: order.side,
        quantity: order.quantity,
        limitPrice: order.limitPrice,
        validUntil: order.validUntil,
        proposedOn: order.placedFor,
      })),
      reminders: bySeat,
      waitingSplits: await loadWaitingSplits(tx, { asOf: date }),
      fetchFailures,
      restoredFiles: await tellOwnerRestores(tx, meeting.id),
      buysOutsideUniverse: await loadBuysOutsideUniverse(tx),
      ...(await loadTeam(tx)),
    };
  });
}
