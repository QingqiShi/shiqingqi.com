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
 * The look of each agent. The portfolio manager gets a crown and the risk
 * officer a guard cap. An analyst gets a hat and a tint by its position among
 * all the analysts ever hired, so that dismissing one does not change the
 * others' looks. After the last hat, the hats start over and the tints shift
 * by one.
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
