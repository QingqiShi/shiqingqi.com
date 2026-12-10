import { z } from "zod";
import { fencedText } from "./plain-text.ts";
import type { ServerClient } from "./server-client.ts";

const waitingSchema = z.object({
  orders: z.array(
    z.object({ id: z.string(), signedBy: z.string().nullable() }).loose(),
  ),
});

/** The risk officer's sign-off request, with the orders that wait for it and that were not delivered to it, of this team session or an earlier one. */
export function signOffRequest(waiting: unknown): string {
  return `Risk sign-off. The orders below, proposed by the portfolio manager, wait for your decision; please approve or veto each one. An order opens the moment you approve it.

${fencedText(waiting)}`;
}

/** The orders that the risk officer has decided on and that were not delivered to the portfolio manager. */
export function signOffResult(decided: unknown): string {
  return `The risk officer has decided on the orders below:

${fencedText(decided)}`;
}

/** The orders that the risk officer has decided on. */
export function decidedOrders(body: unknown): string[] {
  return waitingSchema
    .parse(body)
    .orders.filter((order) => order.signedBy !== null)
    .map((order) => order.id);
}

/**
 * The sign-off request for the proposed orders that wait, of this team
 * session or an earlier one, and are not in `delivered`, with their ids;
 * undefined when there are none.
 */
export async function signOffRequestFor(
  server: ServerClient,
  agentId: string,
  delivered: ReadonlySet<string>,
): Promise<{ text: string; ids: string[] } | undefined> {
  const { orders } = waitingSchema.parse(
    await server.must("get_orders", { status: ["proposed"] }, agentId),
  );
  const waiting = orders.filter(
    (order) => order.signedBy === null && !delivered.has(order.id),
  );
  if (waiting.length === 0) return undefined;
  return {
    text: signOffRequest(waiting),
    ids: waiting.map((order) => order.id),
  };
}

/**
 * The sign-off result for the decisions on orders that are not in `delivered`,
 * with their ids; undefined when there are none.
 */
export async function signOffResultFor(
  server: ServerClient,
  agentId: string,
  delivered: ReadonlySet<string>,
): Promise<{ text: string; decided: string[] } | undefined> {
  const { orders } = waitingSchema.parse(
    await server.must(
      "get_orders",
      { ofTeamSession: server.teamSessionId },
      agentId,
    ),
  );
  const decided = orders.filter(
    (order) => order.signedBy !== null && !delivered.has(order.id),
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
        teamSessionId: z.string(),
        signedBy: z.string().nullable(),
      })
      .loose(),
  ),
});

/**
 * What a runner process begins with from the orders: every order that waits
 * for the risk officer (`waiting`), of this team session or an earlier one,
 * and the pending notices that a resumed team session still owes from its
 * own: the sign-off request when an order proposed in this team session
 * waits and was not delivered to the risk officer (`asked`), and the result
 * when a decision of this team session was not delivered to the PM
 * (`told`). A proposal of an earlier team session brings no request: the
 * PM's index counts it.
 */
export async function pendingNoticesOnResume(
  server: ServerClient,
  agentId: string,
  asked: ReadonlySet<string>,
  told: ReadonlySet<string>,
): Promise<{ waiting: string[]; signOff: boolean; signOffResult: boolean }> {
  const waiting = proposedSchema
    .parse(await server.must("get_orders", { status: ["proposed"] }, agentId))
    .orders.filter((order) => order.signedBy === null);
  const body = await server.must(
    "get_orders",
    { ofTeamSession: server.teamSessionId },
    agentId,
  );
  return {
    waiting: waiting.map((order) => order.id),
    signOff: waiting.some(
      (order) =>
        order.teamSessionId === server.teamSessionId && !asked.has(order.id),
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

/** The proposed orders, of this team session or an earlier one, that have neither an approval nor a veto. */
export async function unsignedOrders(
  server: ServerClient,
  agentId: string,
): Promise<UnsignedOrder[]> {
  const { orders } = unsignedSchema.parse(
    await server.must("get_orders", { status: ["proposed"] }, agentId),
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
