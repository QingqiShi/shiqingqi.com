import type { ServerClient } from "../server-client.ts";
import { ordersSchema } from "./check-message-log.ts";
import { risk } from "./scripted-team.ts";

/** Signs every order that waits for the risk officer. */
export async function signAllOrders(
  server: ServerClient,
  tool: (name: string, input: Record<string, unknown>) => Promise<string>,
): Promise<void> {
  const { orders } = ordersSchema.parse(
    await server.must(
      "get_orders",
      { status: ["proposed"], teamSessionId: server.teamSessionId },
      risk.id,
    ),
  );
  for (const order of orders.filter((o) => o.signedBy === null)) {
    await tool("sign_off", {
      orderId: order.id,
      verdict: "approve",
      note: "[scripted] within the policy",
    });
  }
}
