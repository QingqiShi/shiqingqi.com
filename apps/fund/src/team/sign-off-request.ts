import { z } from "zod";
import { fencedText } from "./plain-text.ts";
import type { ServerClient } from "./server-client.ts";

const waitingSchema = z.object({
  orders: z.array(
    z.object({ id: z.string(), signedBy: z.string().nullable() }).loose(),
  ),
});

/** The sign-off request for the risk officer, listing `waiting`: the orders from this team session or an earlier one that wait for a decision and were not delivered to the risk officer yet. */
export function signOffRequest(waiting: unknown): string {
  return `Risk sign-off. The portfolio manager proposed the orders below. They wait for your decision; please approve or veto each one. An order opens the moment you approve it.

${fencedText(waiting)}`;
}

/** The message that tells the PM about `decided`: orders that the risk officer decided on and that were not delivered to the PM yet. */
export function signOffResult(decided: unknown): string {
  return `The risk officer has decided on the orders below:

${fencedText(decided)}`;
}

/** The ids of the orders that the risk officer has decided on. */
export function decidedOrders(body: unknown): string[] {
  return waitingSchema
    .parse(body)
    .orders.filter((order) => order.signedBy !== null)
    .map((order) => order.id);
}

/**
 * The sign-off request for the proposed orders that wait for a decision and
 * are not in `delivered`, from this team session or an earlier one, with
 * their ids. Undefined when there are none.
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
 * The sign-off result for the orders of this team session that the risk
 * officer decided on and that are not in `delivered`, with their ids.
 * Undefined when there are none.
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
 * What a runner process reads from the orders when it resumes a team
 * session. `waiting` holds the ids of every order that waits for the risk
 * officer, from this team session or an earlier one. The other two fields
 * say which notices the resumed team session still owes. `signOff` is true
 * when an order proposed in this team session waits and was not delivered to
 * the risk officer (`asked`). `signOffResult` is true when a decision in this
 * team session was not delivered to the PM (`told`). A proposal from an
 * earlier team session owes no request, because the PM's index counts it.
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
        // Left out until this session's ideal portfolio is written.
        quantity: z.number().optional(),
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
  quantity?: number;
  limitPrice: number;
}

/** The proposed orders from this team session or an earlier one that the risk officer has neither approved nor vetoed. */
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

/** The message to the PM, when no one has work left, about orders that the risk officer has not decided on. */
export function unsignedLine(orders: readonly UnsignedOrder[]): string {
  const lines = orders.map(
    (order) =>
      `- ${order.symbol} ${order.side}${order.quantity === undefined ? "" : ` ${String(order.quantity)} shares`}, limit ${String(order.limitPrice)} (${order.id})`,
  );
  return [
    `The risk officer hasn't signed off on ${orders.length === 1 ? "this order" : "these orders"} yet:`,
    ...lines,
    "You can chase the risk officer or cancel. An unsigned order waits for the risk officer until it is signed, you cancel it or its expiry date passes.",
  ].join("\n");
}
