import type { TeamAgent } from "./roster.ts";
import type { Turn } from "./types.ts";

/** A new turn of `agent`, which the runner has just decided to start. */
export function newTurn(id: number, agent: TeamAgent): Turn {
  return {
    id,
    agent,
    started: Date.now(),
    taken: { start: false, lines: [] },
    note: undefined,
    start: false,
  };
}
