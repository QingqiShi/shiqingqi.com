import type { FundDb } from "#src/db/types.ts";
import { MARKET_TIME_ZONE } from "../guardrails.ts";
import { addDays } from "../ledger/add-days.ts";
import { navClose } from "../ledger/nav-close.ts";
import { roundCents } from "../ledger/round-cents.ts";
import { exchangeDate } from "../market/exchange-date.ts";
import { listReminders } from "../reminders/list-reminders.ts";
import { getOrders } from "../trading/get-orders.ts";
import { seatStatus } from "../trading/seat-status.ts";
import type { Order, Seat } from "../types.ts";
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
 * Where the fund stands now, for one seat, in short: the book as of now
 * (the closes up to today), its NAV and the close it is as of, every order
 * that is open or waits for the risk officer's sign-off, and the seat's own
 * reminders, each marked when it is due.
 */
export async function getStatus(
  db: FundDb,
  { seat, now = new Date() }: { seat: Pick<Seat, "id">; now?: Date },
) {
  const today = exchangeDate(now, MARKET_TIME_ZONE);
  const book = await getBook(db, { date: addDays(today, 1), asOf: today });
  const orders = await getOrders(db, { status: ["open", "proposed"] }, { now });
  const reminders = await listReminders(db, { seat: seat.id });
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
    orders: orders.toReversed().map(statusOrder),
    reminders: reminders.map((reminder) => ({
      id: reminder.id,
      dueOn: reminder.dueOn,
      due: reminder.dueOn <= today,
      body: reminder.body,
      setBy: reminder.createdBy,
    })),
  };
}
