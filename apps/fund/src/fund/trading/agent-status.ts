import type { Order } from "../types.ts";

/** An order's status in the words of the tool descriptions: an order is cancelled or lapses. */
export function agentStatus(status: Order["status"]): string {
  switch (status) {
    case "withdrawn":
      return "cancelled";
    case "dropped":
      return "lapsed";
    default:
      return status;
  }
}
