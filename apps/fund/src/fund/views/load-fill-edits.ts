import { inArray } from "drizzle-orm";
import "server-only";
import type { FundDb } from "#src/db/types.ts";
import { cancelDates } from "../desk/cancel-dates.ts";
import { fills, orders } from "../fund-schema.ts";
import { optionalInstrumentOf } from "../ledger/instrument-of.ts";
import { loadConfirmedSplits } from "../ledger/load-confirmed-splits.ts";
import type { LedgerSplit } from "../ledger/replay-ledger.ts";
import { orderUnits } from "../orders/order-units.ts";
import { reachedDesk } from "../orders/reached-desk.ts";
import type { Fill, Instrument, Order } from "../types.ts";
import { fillForm, type FillFormOrder } from "./fill-form.ts";

/** A recorded fill, with the values that its edit form starts with. */
export interface FillEdit {
  fillId: string;
  /** The commission recorded, in USD. */
  fee: number;
  order: FillFormOrder;
}

interface OrderWithFills {
  order: Order;
  cancelledOn: string | null;
  fills: Fill[];
  splits: LedgerSplit[];
}

/** The orders with these ids, each with its fills and the date the PM cancelled it (null when it was not cancelled). */
async function ordersWithFills(
  db: FundDb,
  ids: readonly string[],
): Promise<Map<string, OrderWithFills>> {
  if (ids.length === 0) return new Map();
  const [rows, fillRows, splits] = await Promise.all([
    db
      .select()
      .from(orders)
      .where(inArray(orders.id, [...ids])),
    db
      .select()
      .from(fills)
      .where(inArray(fills.orderId, [...ids])),
    loadConfirmedSplits(db),
  ]);
  const cancelledOnOf = await cancelDates(db, rows);
  return new Map(
    rows.map((order) => [
      order.id,
      {
        order,
        cancelledOn: cancelledOnOf.get(order.id) ?? null,
        fills: fillRows.filter((fill) => fill.orderId === order.id),
        splits,
      },
    ]),
  );
}

/** The order with its shares and limit price in the share units of `day` (`orderUnits`), and the shares that remain open after `others`. */
function inUnitsOf(
  { order, splits }: OrderWithFills,
  others: readonly Fill[],
  day?: string,
): { order: Order; open: number } {
  const units = orderUnits(order, others, splits, day);
  return {
    order: {
      ...order,
      quantity: units.quantity,
      limitPrice: units.limitPrice,
    },
    open: units.open,
  };
}

/** The edit form of each of these recorded fills, keyed by fill id. */
export async function loadFillEdits(
  db: FundDb,
  {
    today,
    fillIds,
    instruments,
  }: { today: string; fillIds: readonly string[]; instruments: Instrument[] },
): Promise<Map<string, FillEdit>> {
  if (fillIds.length === 0) return new Map();
  const fillRows = await db
    .select()
    .from(fills)
    .where(inArray(fills.id, [...fillIds]));
  const instrumentFor = optionalInstrumentOf(instruments);
  const orderOf = await ordersWithFills(
    db,
    fillRows.map((fill) => fill.orderId),
  );
  const edits = new Map<string, FillEdit>();
  for (const fill of fillRows) {
    const found = orderOf.get(fill.orderId);
    if (!found) continue;
    const inUnits = inUnitsOf(
      found,
      found.fills.filter((other) => other.id !== fill.id),
      fill.filledOn,
    );
    const order = fillForm(
      inUnits.order,
      { name: instrumentFor(fill.symbol)?.name ?? fill.symbol },
      {
        today: today < fill.filledOn ? fill.filledOn : today,
        open: inUnits.open,
        cancelledOn: found.cancelledOn,
        recorded: found.fills.map((other) => other.id),
        prefill: {
          quantity: fill.quantity,
          price: fill.price,
          filledOn: fill.filledOn,
        },
      },
    );
    edits.set(fill.id, { fillId: fill.id, fee: fill.fee, order });
  }
  return edits;
}

/**
 * The fill form for each order in `orderIds` that went to the trading desk
 * (`reachedDesk`), is `open`, `expired` or `cancelled`, and has shares not
 * recorded as filled. This lets the user record late a fill that happened before the
 * order ended.
 */
export async function loadLateFills(
  db: FundDb,
  {
    today,
    orderIds,
    instruments,
  }: { today: string; orderIds: readonly string[]; instruments: Instrument[] },
): Promise<Map<string, FillFormOrder>> {
  const instrumentFor = optionalInstrumentOf(instruments);
  const forms = new Map<string, FillFormOrder>();
  for (const found of (await ordersWithFills(db, orderIds)).values()) {
    if (
      !["open", "expired", "cancelled"].includes(found.order.status) ||
      !reachedDesk(found.order)
    ) {
      continue;
    }
    const { order, open } = inUnitsOf(found, found.fills);
    if (open === 0) continue;
    forms.set(
      order.id,
      fillForm(
        order,
        { name: instrumentFor(order.symbol)?.name ?? order.symbol },
        {
          today,
          open,
          cancelledOn: found.cancelledOn,
          recorded: found.fills.map((fill) => fill.id),
        },
      ),
    );
  }
  return forms;
}
