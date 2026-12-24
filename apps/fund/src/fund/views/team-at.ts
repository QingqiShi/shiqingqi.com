import type { ReplayAgent } from "./load-live-message-log.ts";

/** The team at the ISO instant `at`. */
export function teamAt(
  agents: readonly ReplayAgent[],
  at: string,
): ReplayAgent[] {
  return agents.filter(
    (agent) =>
      (agent.role !== "analyst" || agent.createdAt <= at) &&
      (agent.dismissedAt === null || agent.dismissedAt > at),
  );
}

/** The manager of a team that has no other agent; null for any other team. Its message log says almost nothing, because no one is there to talk to. */
export function managerAlone(
  team: readonly Pick<ReplayAgent, "id" | "role">[],
): string | null {
  const pm = team.find((agent) => agent.role === "pm");
  return team.length === 1 && pm !== undefined ? pm.id : null;
}
