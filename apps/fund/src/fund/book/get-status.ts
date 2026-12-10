import { count, desc, eq, gte, lt } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { investorNotes } from "../desk/investor-notes-schema.ts";
import { meetings, orderNotes } from "../fund-schema.ts";
import { addDays } from "../ledger/add-days.ts";
import { navClose } from "../ledger/nav-close.ts";
import { roundCents } from "../ledger/round-cents.ts";
import { exchangeDate } from "../market/exchange-date.ts";
import { listReminders } from "../reminders/list-reminders.ts";
import { getOrders, type SeatOrder } from "../trading/get-orders.ts";
import { seatStatus } from "../trading/seat-status.ts";
import { MARKET_TIME_ZONE } from "../trading-terms.ts";
import type { Order, Seat } from "../types.ts";
import { getBook } from "./get-book.ts";

/** An order in one line: no rationale and no other long text. */
export interface StatusOrder {
  id: string;
  symbol: string;
  side: Order["side"];
  quantity: number;
  /** The shares recorded as filled so far. */
  filledQuantity: number;
  limitPrice: number;
  validUntil: string;
  status: string;
  riskOfficer: "approved" | "vetoed" | "none";
}

function statusOrder(order: SeatOrder): StatusOrder {
  return {
    id: order.id,
    symbol: order.symbol,
    side: order.side,
    quantity: order.quantity,
    filledQuantity: order.filledQuantity,
    limitPrice: order.limitPrice,
    validUntil: order.validUntil,
    status: seatStatus(order.status),
    riskOfficer:
      order.signoffVerdict === "approve"
        ? "approved"
        : order.signoffVerdict === "veto"
          ? "vetoed"
          : "none",
  };
}

/**
 * When the session before `meetingId` began, or the latest session when
 * there is no `meetingId`; undefined when there is no such session.
 */
async function previousSessionBegan(
  db: FundDb,
  meetingId: string | null,
): Promise<Date | undefined> {
  const current =
    meetingId === null
      ? undefined
      : (
          await db
            .select({ openedAt: meetings.openedAt })
            .from(meetings)
            .where(eq(meetings.id, meetingId))
        ).at(0);
  const previous = (
    await db
      .select({ openedAt: meetings.openedAt })
      .from(meetings)
      .where(
        current === undefined
          ? undefined
          : lt(meetings.openedAt, current.openedAt),
      )
      .orderBy(desc(meetings.openedAt))
      .limit(1)
  ).at(0);
  return previous?.openedAt;
}

/** How many notes of `table` were left since `since`; all of them when it is undefined. */
async function notesSince(
  db: FundDb,
  table: typeof orderNotes | typeof investorNotes,
  since: Date | undefined,
): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(table)
    .where(since === undefined ? undefined : gte(table.createdAt, since));
  return row.n;
}

/**
 * Where the fund stands now, for one seat, in short: the book as of now
 * (the closes up to today), its NAV and the close it is as of, every order
 * that is open or waits for the risk officer's sign-off, how many notes
 * the trading desk left on orders and the investor wrote to the portfolio
 * manager since the previous session began (the one before `meetingId`,
 * else the latest), and the seat's own reminders, each marked when it is
 * due.
 */
export async function getStatus(
  db: FundDb,
  {
    seat,
    meetingId = null,
    now = new Date(),
  }: { seat: Pick<Seat, "id">; meetingId?: string | null; now?: Date },
) {
  const today = exchangeDate(now, MARKET_TIME_ZONE);
  const book = await getBook(db, { date: addDays(today, 1), asOf: today });
  const orders = await getOrders(db, { status: ["open", "proposed"] }, { now });
  const reminders = await listReminders(db, { seat: seat.id });
  const since = await previousSessionBegan(db, meetingId);
  return {
    date: today,
    nav: book.nav,
    navAsOfClose: navClose(book.positions),
    cash: book.cash,
    positions: book.positions.map((position) => ({
      symbol: position.symbol,
      shares: position.quantity,
      cost: position.cost,
      marketValue: position.marketValue,
      lots: position.lots.map((lot) => ({
        shares: lot.quantity,
        cost: roundCents(lot.quantity * lot.costPerShare),
        marketValue: lot.marketValue,
        sellableOn: lot.sellableOn,
      })),
      ...(position.note === undefined ? {} : { note: position.note }),
      ...(position.unconfirmedSplitNote === undefined
        ? {}
        : { unconfirmedSplitNote: position.unconfirmedSplitNote }),
    })),
    unconfirmedSplits: book.unconfirmedSplits.map((split) => ({
      symbol: split.symbol,
      date: split.date,
      ratio: `${String(split.numerator)} for ${String(split.denominator)}`,
      sharesBefore: split.sharesBefore,
      sharesAfter: split.sharesAfter,
      cashForFraction: split.cashUsd,
    })),
    orders: orders.toReversed().map(statusOrder),
    notesFromTheTradingDeskSincePreviousSession: await notesSince(
      db,
      orderNotes,
      since,
    ),
    notesFromTheInvestorSincePreviousSession: await notesSince(
      db,
      investorNotes,
      since,
    ),
    reminders: reminders.map((reminder) => ({
      id: reminder.id,
      dueOn: reminder.dueOn,
      due: reminder.dueOn <= today,
      body: reminder.body,
      setBy: reminder.createdBy,
    })),
  };
}
