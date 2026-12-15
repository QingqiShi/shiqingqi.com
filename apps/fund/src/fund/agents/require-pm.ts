import { ServerError } from "../server-error.ts";
import type { Agent } from "../types.ts";

/** Throws a `ServerError` unless the agent is the portfolio manager. */
export function requirePm(
  agent: Pick<Agent, "id" | "role">,
  action: string,
): void {
  if (agent.role !== "pm") {
    throw new ServerError(
      403,
      "wrong_role",
      `Only the portfolio manager can ${action}.`,
    );
  }
}
