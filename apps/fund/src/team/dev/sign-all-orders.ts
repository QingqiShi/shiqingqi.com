import type { PlatformClient } from "../platform-client.ts";
import { risk } from "./canned-team.ts";
import { ordersSchema } from "./check-record.ts";

/** Signs every order that waits for the risk officer. */
export async function signAllOrders(
  platform: PlatformClient,
  tool: (name: string, input: Record<string, unknown>) => Promise<string>,
): Promise<void> {
  const { orders } = ordersSchema.parse(
    await platform.must(
      "get_orders",
      { status: ["proposed"], meetingId: platform.meetingId },
      risk.id,
    ),
  );
  for (const order of orders.filter((o) => o.signedBy === null)) {
    await tool("sign_off", {
      orderId: order.id,
      verdict: "approve",
      note: "[canned] within the policy",
    });
  }
}
