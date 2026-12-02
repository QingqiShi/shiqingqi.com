import { z } from "zod";
import type { PlatformClient } from "./platform-client.ts";

const waitingSchema = z.object({
  orders: z.array(
    z.object({ id: z.string(), signedBy: z.string().nullable() }).loose(),
  ),
});

function json(value: unknown): string {
  return JSON.stringify(value, null, 1);
}

/** The risk officer's sign-off request, with the orders that wait for it and that it was not shown, of this session or an earlier one. */
export function signOffRequest(waiting: unknown): string {
  return `Risk sign-off. The orders below, proposed by the portfolio manager, wait for your decision; please approve or veto each one. An order goes live the moment you approve it.

${json(waiting)}`;
}

/** This session's orders and those that wait for a sign-off, for the portfolio manager after a decision of the risk officer. */
export function signOffResult(after: unknown): string {
  return `After the risk officer's sign-off, this session's orders and those still waiting stand as follows:

${json(after)}`;
}

/** The orders that the risk officer has decided on. */
export function decidedOrders(body: unknown): string[] {
  return waitingSchema
    .parse(body)
    .orders.filter((order) => order.signedBy !== null)
    .map((order) => order.id);
}

/**
 * The sign-off request for the proposed orders that wait, of this session
 * or an earlier one, and are not in `shown`, with their ids; undefined when
 * there are none.
 */
export async function signOffRequestFor(
  platform: PlatformClient,
  seatId: string,
  shown: ReadonlySet<string>,
): Promise<{ text: string; ids: string[] } | undefined> {
  const { orders } = waitingSchema.parse(
    await platform.must("get_orders", { status: ["proposed"] }, seatId),
  );
  const waiting = orders.filter(
    (order) => order.signedBy === null && !shown.has(order.id),
  );
  if (waiting.length === 0) return undefined;
  return {
    text: signOffRequest(waiting),
    ids: waiting.map((order) => order.id),
  };
}

/** The sign-off result with this session's orders and those that wait as they stand now, and the ids of those decided on. */
export async function signOffResultFor(
  platform: PlatformClient,
  seatId: string,
): Promise<{ text: string; decided: string[] }> {
  const body = await platform.must(
    "get_orders",
    { ofMeeting: platform.meetingId },
    seatId,
  );
  return { text: signOffResult(body), decided: decidedOrders(body) };
}

const ordersSchema = z.object({
  orders: z.array(
    z
      .object({
        id: z.string(),
        status: z.string(),
        signedBy: z.string().nullable(),
      })
      .loose(),
  ),
});

/**
 * What a carried-on session still owes from its own orders at the start of
 * a run: the sign-off request when an order proposed in this session waits
 * and the risk officer was not shown it (`asked`), and the result when the
 * chair was not shown a decision of this session (`told`). A proposal of an
 * earlier session brings nothing: the chair's index counts it.
 */
export async function duesOnResume(
  platform: PlatformClient,
  seatId: string,
  asked: ReadonlySet<string>,
  told: ReadonlySet<string>,
): Promise<{ signOff: boolean; signOffResult: boolean }> {
  const proposedHere = ordersSchema.parse(
    await platform.must(
      "get_orders",
      { meetingId: platform.meetingId, status: ["proposed"] },
      seatId,
    ),
  ).orders;
  const body = await platform.must(
    "get_orders",
    { ofMeeting: platform.meetingId },
    seatId,
  );
  return {
    signOff: proposedHere.some(
      (order) => order.signedBy === null && !asked.has(order.id),
    ),
    signOffResult: decidedOrders(body).some((id) => !told.has(id)),
  };
}

const unsignedSchema = z.object({
  orders: z.array(
    z
      .object({
        id: z.string(),
        symbol: z.string(),
        side: z.string(),
        quantity: z.number(),
        limitPrice: z.number(),
        signedBy: z.string().nullable(),
      })
      .loose(),
  ),
});

export interface UnsignedOrder {
  id: string;
  symbol: string;
  side: string;
  quantity: number;
  limitPrice: number;
}

/** The proposed orders, of this session or an earlier one, that have neither an approval nor a veto. */
export async function unsignedOrders(
  platform: PlatformClient,
  seatId: string,
): Promise<UnsignedOrder[]> {
  const { orders } = unsignedSchema.parse(
    await platform.must("get_orders", { status: ["proposed"] }, seatId),
  );
  return orders
    .filter((order) => order.signedBy === null)
    .map(({ id, symbol, side, quantity, limitPrice }) => ({
      id,
      symbol,
      side,
      quantity,
      limitPrice,
    }));
}

/** What the portfolio manager is told, when no one has work left, of orders that the risk officer has not answered. */
export function unsignedLine(orders: readonly UnsignedOrder[]): string {
  const lines = orders.map(
    (order) =>
      `- ${order.symbol} ${order.side} ${String(order.quantity)} shares, limit ${String(order.limitPrice)} (${order.id})`,
  );
  return [
    `The risk officer hasn't signed off on ${orders.length === 1 ? "this order" : "these orders"} yet:`,
    ...lines,
    "You can chase the risk officer or cancel. An unsigned order waits for the risk officer until it is signed, you cancel it or its expiry date passes.",
  ].join("\n");
}
