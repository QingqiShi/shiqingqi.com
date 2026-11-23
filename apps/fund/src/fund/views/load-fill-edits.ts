import { inArray } from "drizzle-orm";
import "server-only";
import type { FundDb } from "#src/db/types.ts";
import { fills, meetings, orders } from "../fund-schema.ts";
import { optionalInstrumentOf } from "../ledger/instrument-of.ts";
import { getInstruments } from "../market/get-instruments.ts";
import type { Instrument, Order } from "../types.ts";
import { fillFormOrder, type FillFormOrder } from "./fill-form-order.ts";

/** A recorded fill as its edit form starts. */
export interface FillEdit {
  fillId: string;
  /** The commission recorded, in USD. */
  fee: number;
  order: FillFormOrder;
}

/** The orders of `ids` with the date of the meeting that cancelled each, if one did. */
async function ordersWithCancel(
  db: FundDb,
  ids: readonly string[],
): Promise<Map<string, { order: Order; cancelledOn: string | null }>> {
  if (ids.length === 0) return new Map();
  const rows = await db
    .select()
    .from(orders)
    .where(inArray(orders.id, [...ids]));
  const meetingIds = rows.flatMap((order) =>
    order.cancelInMeetingId === null ? [] : [order.cancelInMeetingId],
  );
  const cancelling =
    meetingIds.length === 0
      ? []
      : await db
          .select({ id: meetings.id, date: meetings.date })
          .from(meetings)
          .where(inArray(meetings.id, meetingIds));
  const cancelledOnOf = new Map(
    cancelling.map((meeting) => [meeting.id, meeting.date]),
  );
  return new Map(
    rows.map((order) => [
      order.id,
      {
        order,
        cancelledOn:
          order.cancelInMeetingId === null
            ? null
            : (cancelledOnOf.get(order.cancelInMeetingId) ?? null),
      },
    ]),
  );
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
  const orderOf = await ordersWithCancel(
    db,
    fillRows.map((fill) => fill.orderId),
  );
  const edits = new Map<string, FillEdit>();
  for (const fill of fillRows) {
    const found = orderOf.get(fill.orderId);
    if (!found) continue;
    const order = fillFormOrder(
      found.order,
      { name: instrumentFor(fill.symbol)?.name ?? fill.symbol },
      {
        today: today < fill.filledOn ? fill.filledOn : today,
        cancelledOn: found.cancelledOn,
        prefill: {
          quantity: fill.quantity,
          price: fill.price,
          filledOn: fill.filledOn,
        },
      },
    );
    if (order) edits.set(fill.id, { fillId: fill.id, fee: fill.fee, order });
  }
  return edits;
}

/**
 * The fill form for each order of `orderIds` that was live and did not
 * fill, so that a fill can take the place of a day recorded as not filled:
 * an open, expired or cancelled order, from its first session.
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
  for (const { order, cancelledOn } of (
    await ordersWithCancel(db, orderIds)
  ).values()) {
    if (!["open", "expired", "cancelled"].includes(order.status)) continue;
    const form = fillFormOrder(
      order,
      { name: instrumentFor(order.symbol)?.name ?? order.symbol },
      {
        today,
        cancelledOn,
        prefill: { filledOn: order.checkedThrough ?? undefined },
      },
    );
    if (form) forms.set(order.id, form);
  }
  return forms;
}
