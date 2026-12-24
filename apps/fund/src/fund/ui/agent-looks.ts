import type { Subagent } from "../runner-events/step-subagents.ts";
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

/** How the portfolio manager looks. */
export const MANAGER_LOOK: AgentLook = { tint: "cream", hat: "crown" };
/** How a page draws the one that argues against the manager. In the room, each such sub-agent has a tint of its own. */
export const BEAR_LOOK: AgentLook = { tint: "steel", hat: "beanie" };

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
      if (agent.role === "pm") return [agent.id, MANAGER_LOOK];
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

/** The hat of each kind of sub-agent; any other kind wears a sprout. */
const SUBAGENT_HATS: Partial<Record<string, Hat>> = {
  researcher: "phones",
  "bear-case": "beanie",
};

/** A place among `count` that `id` always gets. */
export function placeOf(id: string, count: number): number {
  let hash = 0;
  for (let index = 0; index < id.length; index += 1) {
    hash = (hash * 31 + id.charCodeAt(index)) >>> 0;
  }
  return hash % count;
}

/** How a sub-agent looks: a hat for its kind, and a tint of its own that stays while others come and go. */
export function subagentLook(
  subagent: Pick<Subagent, "id" | "type">,
): AgentLook {
  return {
    tint: ANALYST_TINTS[placeOf(subagent.id, ANALYST_TINTS.length)],
    hat: SUBAGENT_HATS[subagent.type] ?? "sprout",
  };
}
