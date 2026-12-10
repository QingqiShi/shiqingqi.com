import type { RoomAgent } from "../views/load-live-message-log.ts";

export type Tint =
  "cream" | "steel" | "rose" | "sky" | "mint" | "peach" | "lilac" | "lemon";

export type Hat =
  "crown" | "guard" | "beret" | "phones" | "cap" | "beanie" | "sprout" | "bow";

/** How an agent in the room looks: Buddy's body in a tint, and a hat. */
export interface AgentLook {
  tint: Tint;
  hat: Hat;
}

const ANALYST_TINTS: readonly Tint[] = [
  "rose",
  "sky",
  "mint",
  "peach",
  "lilac",
  "lemon",
];
const ANALYST_HATS: readonly Hat[] = [
  "beret",
  "phones",
  "cap",
  "beanie",
  "sprout",
  "bow",
];

/**
 * The look of each agent: the portfolio manager's crown, the risk officer's
 * guard cap, and for an analyst a hat and a tint dealt by its place among all
 * the analysts ever hired, so that a dismissal does not change the others.
 * Past the last hat the deal starts again with the tints moved on by one.
 */
export function agentLooks(
  agentsOldestFirst: readonly RoomAgent[],
): ReadonlyMap<string, AgentLook> {
  const analysts = agentsOldestFirst.filter(
    (agent) => agent.role === "analyst",
  );
  return new Map(
    agentsOldestFirst.map((agent): [string, AgentLook] => {
      if (agent.role === "pm")
        return [agent.id, { tint: "cream", hat: "crown" }];
      if (agent.role === "risk") {
        return [agent.id, { tint: "steel", hat: "guard" }];
      }
      const index = Math.max(0, analysts.indexOf(agent));
      const round = Math.floor(index / ANALYST_HATS.length);
      return [
        agent.id,
        {
          tint: ANALYST_TINTS[(index + round) % ANALYST_TINTS.length],
          hat: ANALYST_HATS[index % ANALYST_HATS.length],
        },
      ];
    }),
  );
}
