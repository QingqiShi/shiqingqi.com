import { z } from "zod";
import rosterData from "./roster.json";

/** The roles that the server stores. Only the portfolio manager runs now; the risk officer and the analysts are kept so that old sessions still read. */
export type AgentRole = "pm" | "risk" | "analyst";

/** An agent of the team, as the runner knows it. */
export interface TeamAgent {
  id: string;
  role: AgentRole;
  /** The name the agents see, in the team's working language. */
  name: string;
  /** The name the server stores and the site shows. */
  displayName: string;
}

const fixedSchema = z.strictObject({
  id: z.string().regex(/^[a-z][a-z0-9-]*$/),
  role: z.literal("pm"),
  name: z.string().min(1),
  displayName: z.string().min(1),
});

/** The agents of every team session, from `roster.json`: the portfolio manager alone. */
export const FIXED_AGENTS: readonly TeamAgent[] = z
  .array(fixedSchema)
  .length(1)
  .parse(rosterData);

/** The portfolio manager. */
export function pmAgent(): TeamAgent {
  return FIXED_AGENTS[0];
}

/**
 * The team of a runner process: the portfolio manager. It also knows the
 * names of the agents that the team had before, which the server sends when
 * the team session opens, because the message log of an old session still
 * names them.
 */
export class Roster {
  readonly #former = new Map<string, string>();

  /** The agents on the team: the portfolio manager. */
  get agents(): readonly TeamAgent[] {
    return FIXED_AGENTS;
  }

  /** True when the agent is on the team. */
  has(id: string): boolean {
    return FIXED_AGENTS.some((agent) => agent.id === id);
  }

  /** Like `has`, but returns the agent, and throws when it is not on the team. */
  get(id: string): TeamAgent {
    const agent = FIXED_AGENTS.find((candidate) => candidate.id === id);
    if (!agent) throw new Error(`There is no agent ${id}.`);
    return agent;
  }

  /** The name of an agent on the team or of one that left it; the id when it is unknown. */
  readonly nameOf = (id: string): string =>
    FIXED_AGENTS.find((agent) => agent.id === id)?.name ??
    this.#former.get(id) ??
    id;

  pm(): TeamAgent {
    return pmAgent();
  }

  /** What `open_team_session` gets: the agents with the names the site shows. */
  forOpen(): { id: string; role: string; name: string }[] {
    return FIXED_AGENTS.map((agent) => ({
      id: agent.id,
      role: agent.role,
      name: agent.displayName,
    }));
  }

  /** When the team session opens: keeps the names of the agents that left the team. */
  load(former: readonly { id: string; name: string }[]): void {
    this.#former.clear();
    for (const { id, name } of former) this.#former.set(id, name);
  }
}
