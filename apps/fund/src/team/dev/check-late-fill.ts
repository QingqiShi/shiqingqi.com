import { z } from "zod";
import { loadIndex } from "../load-index.ts";
import { openingMessage } from "../run-team-session.ts";
import type { ServerClient } from "../server-client.ts";
import type { Checks } from "./checks.ts";
import { userPosts } from "./user-sets-back.ts";

const ordersSchema = z.object({
  orders: z.array(
    z.object({
      id: z.string(),
      status: z.string(),
      side: z.enum(["buy", "sell"]),
      quantity: z.number(),
      limitPrice: z.number(),
      placedFor: z.string(),
      filledQuantity: z.number(),
      notesFromTheTradingDesk: z.array(z.object({ note: z.string() })),
    }),
  ),
});

const PARTIAL_NOTE = "[scripted] The broker filled only a part of it.";
const LATER_NOTE = "[scripted] The rest filled the next morning.";

/**
 * Fills that the user records on the site after the scripted days, as the
 * broker reports them: a part of an open order with a note, then a note on
 * the order alone, then the rest. The order stays open after the part and
 * is filled after the rest; the PM's `get_orders` gives both fills and both
 * notes, and the index of its next first message counts the notes.
 * Gives that first message.
 */
export async function checkLateFill(
  server: ServerClient,
  pmId: string,
  /** The last scripted day, whose orders are open. */
  lastDay: string,
  checks: Checks,
): Promise<string | undefined> {
  const post = userPosts();
  const ordersNow = async () =>
    ordersSchema.parse(await server.must("get_orders", {}, pmId)).orders;
  const open = (await ordersNow()).filter(
    ({ status, placedFor, quantity }) =>
      status === "open" && placedFor <= lastDay && quantity >= 2,
  );
  const order = open.find(({ side }) => side === "buy") ?? open.at(0);
  if (order === undefined) {
    checks.check(
      "L. the scripted days leave an open order of at least 2 shares",
      false,
    );
    return undefined;
  }
  const part = Math.floor(order.quantity / 2);
  const fill = (quantity: number, note?: string) =>
    post(
      `/api/orders/${order.id}/fill`,
      {
        quantity,
        price: order.limitPrice,
        fee: 1,
        filledOn: lastDay,
        ...(note === undefined ? {} : { note }),
      },
      "/",
    );
  await fill(part, PARTIAL_NOTE);
  const afterPart = (await ordersNow()).find(({ id }) => id === order.id);
  await post(`/api/orders/${order.id}/notes`, { body: LATER_NOTE }, "/");
  await fill(order.quantity - part);
  const afterAll = (await ordersNow()).find(({ id }) => id === order.id);
  checks.check(
    "L. a part fill leaves the order open with the rest, the rest fills it, and get_orders gives the PM every fill and the notes from the trading desk",
    afterPart?.status === "open" &&
      afterPart.filledQuantity === part &&
      afterAll?.status === "filled" &&
      afterAll.filledQuantity === order.quantity &&
      afterAll.notesFromTheTradingDesk.map(({ note }) => note).join("|") ===
        `${PARTIAL_NOTE}|${LATER_NOTE}`,
    JSON.stringify({ afterPart, afterAll }),
  );
  const opening = openingMessage(await loadIndex(server, pmId), undefined);
  checks.check(
    "L. the index of the PM's next first message counts the notes from the trading desk",
    opening.includes("\n- Notes from the trading desk: 2 (get_orders)."),
    opening,
  );
  return opening;
}
