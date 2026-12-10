import { inArray } from "drizzle-orm";
import "server-only";
import type { FundDb } from "#src/db/types.ts";
import { cancelDates } from "../desk/cancel-dates.ts";
import { fills, orders } from "../fund-schema.ts";
import { optionalInstrumentOf } from "../ledger/instrument-of.ts";
import { loadConfirmedSplits } from "../ledger/load-confirmed-splits.ts";
import type { LedgerSplit } from "../ledger/replay-ledger.ts";
import { getInstruments } from "../market/get-instruments.ts";
import { orderUnits } from "../orders/order-units.ts";
import type { Fill, Instrument, Order } from "../types.ts";
import { fillForm, type FillFormOrder } from "./fill-form.ts";

/** A recorded fill as its edit form starts. */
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

/** The orders of `ids` with the date of the PM's cancel of each, if there was one, and their fills. */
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

/** The order in the share units of `day` (`orderUnits`), with the shares that `others` leave open. */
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

/** The edit form of each recorded fill, by fill id. */
export async function loadFillEdits(
  db: FundDb,
  { today, instruments }: { today: string; instruments?: Instrument[] },
): Promise<Map<string, FillEdit>> {
  const fillRows = await db.select().from(fills);
  const instrumentFor = optionalInstrumentOf(
    instruments ?? (await getInstruments(db)),
  );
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
 * The fill form for each order of `orderIds` that was open and has shares
 * not recorded as filled, so that a fill made before its end can be
 * recorded late: an open, expired or cancelled order the risk officer
 * approved.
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
      found.order.signoffVerdict !== "approve"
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
