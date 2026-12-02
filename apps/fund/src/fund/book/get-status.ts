import type { FundDb } from "#src/db/types.ts";
import { roundCents } from "../ledger/round-cents.ts";
import { listReminders } from "../reminders/list-reminders.ts";
import { getOrders } from "../trading/get-orders.ts";
import { seatStatus } from "../trading/seat-status.ts";
import type { Meeting, Order, Seat } from "../types.ts";
import { getBook } from "./get-book.ts";

/** An order in one line: no rationale and no other long text. */
export interface StatusOrder {
  id: string;
  symbol: string;
  side: Order["side"];
  quantity: number;
  limitPrice: number;
  validUntil: string;
  status: string;
  riskOfficer: "approved" | "vetoed" | "none";
}

function statusOrder(order: Order): StatusOrder {
  return {
    id: order.id,
    symbol: order.symbol,
    side: order.side,
    quantity: order.quantity,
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
 * Where the fund stands at the open of the meeting, for one seat, in short:
 * the book, the open orders, the orders of this meeting with the proposals
 * that wait for a sign-off (`ofMeeting`), and the seat's own pending
 * reminders.
 */
export async function getStatus(
  db: FundDb,
  {
    meeting,
    seat,
  }: { meeting: Pick<Meeting, "id" | "date">; seat: Pick<Seat, "id"> },
) {
  const book = await getBook(db, { date: meeting.date });
  const [open, ofThisMeeting] = await Promise.all([
    getOrders(db, { status: ["open"] }),
    getOrders(db, { ofMeeting: meeting.id }),
  ]);
  const byId = new Map(
    [...ofThisMeeting, ...open].map((order) => [order.id, order]),
  );
  const reminders = await listReminders(db, { seat: seat.id });
  return {
    date: book.date,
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
        sellableFrom: lot.unlockOn,
      })),
      ...(position.note === undefined ? {} : { note: position.note }),
      ...(position.waitingSplitNote === undefined
        ? {}
        : { waitingSplitNote: position.waitingSplitNote }),
    })),
    waitingSplits: book.waitingSplits.map((split) => ({
      symbol: split.symbol,
      date: split.date,
      ratio: `${String(split.numerator)} for ${String(split.denominator)}`,
      sharesBefore: split.sharesBefore,
      sharesAfter: split.sharesAfter,
      cashForFraction: split.cashUsd,
    })),
    orders: [...byId.values()].map(statusOrder),
    reminders: reminders.map((reminder) => ({
      id: reminder.id,
      dueOn: reminder.dueOn,
      body: reminder.body,
      setBy: reminder.createdBy,
    })),
  };
}
