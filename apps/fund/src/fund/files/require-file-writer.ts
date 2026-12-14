import { ServerError } from "../server-error.ts";
import type { Agent } from "../types.ts";
import { privateOwner, READ_ONLY_PATHS } from "./check-file-path.ts";

/**
 * Throws a `ServerError` when the agent may not write or delete the file:
 * the playbook and the risk policy are records of the former team that no
 * agent changes, and a file under `private/<x>/` is for the agent whose id
 * is `<x>`. Every agent can read the playbook and the risk policy.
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
      "This file is in another agent's own folder, which only that agent can change.",
    );
  }
  if (READ_ONLY_PATHS.includes(path)) {
    throw new ServerError(
      403,
      "read_only",
      `${path} is kept as a record of the team that ran the fund before, and no one changes it.`,
    );
  }
}
