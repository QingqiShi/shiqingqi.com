import type { Order } from "../types.ts";

/** An order's status as the tool descriptions name it: `withdrawn` is `cancelled`, and `dropped` is `lapsed`. */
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
