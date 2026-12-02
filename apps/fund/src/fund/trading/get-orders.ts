import { and, desc, eq, inArray, or, type SQL } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { fills, journalEntries, orders } from "../fund-schema.ts";
import { commission } from "../ledger/commission.ts";
import type { Fill, Order } from "../types.ts";

export interface OrderFilter {
  status?: readonly Order["status"][];
  meetingId?: string;
  /** The orders of that meeting as its seats see them (`ofMeeting`). */
  ofMeeting?: string;
  symbol?: string;
}

/**
 * The orders of a meeting as its seats see them: those proposed in it,
 * those of earlier days that the risk officer decided in it, and every
 * proposal that still waits for a sign-off, of any day.
 */
export function ofMeeting(db: FundDb, meetingId: string): SQL | undefined {
  return or(
    eq(orders.meetingId, meetingId),
    eq(orders.status, "proposed"),
    inArray(
      orders.id,
      db
        .select({ id: journalEntries.orderId })
        .from(journalEntries)
        .where(
          and(
            eq(journalEntries.meetingId, meetingId),
            inArray(journalEntries.kind, ["buy", "sell", "vetoed"]),
          ),
        ),
    ),
  );
}

/** An order as a seat reads it, with what trading it costs. USD. */
export type SeatOrder = Order & {
  /** For a proposed or open order: the commission if all of it fills at the limit. */
  estimatedCommission: number | null;
  /** For a filled order: the fill, with the commission paid. */
  fill: Pick<Fill, "quantity" | "price" | "fee" | "filledOn"> | null;
};

export function withEstimatedCommission<T extends Order>(
  order: T,
): T & Pick<SeatOrder, "estimatedCommission"> {
  return {
    ...order,
    estimatedCommission:
      order.status === "proposed" || order.status === "open"
        ? commission(order.quantity, order.limitPrice)
        : null,
  };
}

/** Orders, newest first. */
export async function getOrders(
  db: FundDb,
  { status, meetingId, ofMeeting: of, symbol }: OrderFilter = {},
): Promise<SeatOrder[]> {
  const conditions: (SQL | undefined)[] = [];
  if (status !== undefined && status.length > 0) {
    conditions.push(inArray(orders.status, [...status]));
  }
  if (meetingId !== undefined) conditions.push(eq(orders.meetingId, meetingId));
  if (of !== undefined) conditions.push(ofMeeting(db, of));
  if (symbol !== undefined) conditions.push(eq(orders.symbol, symbol));
  const rows = await db
    .select()
    .from(orders)
    .where(and(...conditions))
    .orderBy(desc(orders.createdAt));
  const filled = rows.filter((order) => order.status === "filled");
  const fillRows =
    filled.length === 0
      ? []
      : await db
          .select()
          .from(fills)
          .where(
            inArray(
              fills.orderId,
              filled.map((order) => order.id),
            ),
          );
  const fillOf = new Map(fillRows.map((fill) => [fill.orderId, fill]));
  return rows.map((order) => {
    const fill = fillOf.get(order.id);
    return {
      ...withEstimatedCommission(order),
      fill: fill
        ? {
            quantity: fill.quantity,
            price: fill.price,
            fee: fill.fee,
            filledOn: fill.filledOn,
          }
        : null,
    };
  });
}
