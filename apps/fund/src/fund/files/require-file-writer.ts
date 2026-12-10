import { ServerError } from "../server-error.ts";
import type { Agent } from "../types.ts";
import {
  PLAYBOOK_PATH,
  privateOwner,
  RISK_POLICY_PATH,
  THESIS_PATH,
} from "./check-file-path.ts";

/**
 * Throws a `ServerError` when the agent may not write or delete the file:
 * the thesis and the playbook are for the portfolio manager only, the risk
 * policy is for the risk officer only, and a file under `private/<x>/` is for
 * the agent whose id is `<x>`. Every agent can read the thesis and the risk
 * policy.
 */
export function requireFileWriter(
  agent: Pick<Agent, "id" | "role">,
  path: string,
): void {
  const owner = privateOwner(path);
  if (owner !== undefined && owner !== agent.id) {
    throw new ServerError(
      403,
      "not_your_folder",
      "This file is in a colleague's own folder, which only that colleague can change.",
    );
  }
  if (path === THESIS_PATH && agent.role !== "pm") {
    throw new ServerError(
      403,
      "wrong_role",
      "Only the portfolio manager writes the investment thesis (thesis.md). To have it changed, make your case to the portfolio manager.",
    );
  }
  if (path === PLAYBOOK_PATH && agent.role !== "pm") {
    throw new ServerError(
      403,
      "wrong_role",
      "Only the portfolio manager writes the playbook (playbook.md). To have it changed, make your case to the portfolio manager.",
    );
  }
  if (path === RISK_POLICY_PATH && agent.role !== "risk") {
    throw new ServerError(
      403,
      "wrong_role",
      "Only the risk officer writes the risk policy (risk-policy.md). To have it changed, make your case to the risk officer.",
    );
  }
}
