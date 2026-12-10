import { ServerError } from "../server-error.ts";
import type { Agent } from "../types.ts";

/** The only roles the server gives meaning to. Any other role is the runner's own. */
export type ServerRole = "pm" | "risk" | "analyst";

const ROLE_NAMES: Record<ServerRole, string> = {
  pm: "the portfolio manager",
  risk: "the risk officer",
  analyst: "an analyst",
};

export function requireRole(
  agent: Pick<Agent, "id" | "role">,
  role: ServerRole,
  action: string,
): void {
  if (agent.role !== role) {
    throw new ServerError(
      403,
      "wrong_role",
      `Only ${ROLE_NAMES[role]} can ${action}.`,
    );
  }
}
