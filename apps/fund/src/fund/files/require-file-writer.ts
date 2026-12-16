import { ServerError } from "../server-error.ts";
import type { Agent } from "../types.ts";
import { privateOwner } from "./check-file-path.ts";

/**
 * Throws a `ServerError` when the agent may not write or delete the file: a
 * file under `private/<x>/` is for the agent whose id is `<x>`.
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
}
