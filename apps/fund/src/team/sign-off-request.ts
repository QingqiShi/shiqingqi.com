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

/** The orders that the risk officer has decided on and the portfolio manager was not shown. */
export function signOffResult(decided: unknown): string {
  return `The risk officer has decided on the orders below:

${json(decided)}`;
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

/**
 * The sign-off result for the decisions on orders that are not in `shown`,
 * with their ids; undefined when there are none.
 */
export async function signOffResultFor(
  platform: PlatformClient,
  seatId: string,
  shown: ReadonlySet<string>,
): Promise<{ text: string; decided: string[] } | undefined> {
  const { orders } = waitingSchema.parse(
    await platform.must(
      "get_orders",
      { ofMeeting: platform.meetingId },
      seatId,
    ),
  );
  const decided = orders.filter(
    (order) => order.signedBy !== null && !shown.has(order.id),
  );
  if (decided.length === 0) return undefined;
  return {
    text: signOffResult(decided),
    decided: decided.map((order) => order.id),
  };
}

const proposedSchema = z.object({
  orders: z.array(
    z
      .object({
        id: z.string(),
        meetingId: z.string(),
        signedBy: z.string().nullable(),
      })
      .loose(),
  ),
});

/**
 * What a run begins with from the orders: every order that waits for the
 * risk officer (`waiting`), of this session or an earlier one, and what a
 * carried-on session still owes from its own: the sign-off request when an
 * order proposed in this session waits and the risk officer was not shown it
 * (`asked`), and the result when the chair was not shown a decision of this
 * session (`told`). A proposal of an earlier session brings no request: the
 * chair's index counts it.
 */
export async function duesOnResume(
  platform: PlatformClient,
  seatId: string,
  asked: ReadonlySet<string>,
  told: ReadonlySet<string>,
): Promise<{ waiting: string[]; signOff: boolean; signOffResult: boolean }> {
  const waiting = proposedSchema
    .parse(await platform.must("get_orders", { status: ["proposed"] }, seatId))
    .orders.filter((order) => order.signedBy === null);
  const body = await platform.must(
    "get_orders",
    { ofMeeting: platform.meetingId },
    seatId,
  );
  return {
    waiting: waiting.map((order) => order.id),
    signOff: waiting.some(
      (order) => order.meetingId === platform.meetingId && !asked.has(order.id),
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
