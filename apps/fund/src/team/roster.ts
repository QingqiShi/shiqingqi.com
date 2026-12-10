import { z } from "zod";
import rosterData from "./roster.json";

export type AgentRole = "pm" | "risk" | "analyst";

/** An agent of the team, as the runner knows it. */
export interface TeamAgent {
  id: string;
  role: AgentRole;
  /** The name the agents see, in the team's working language. */
  name: string;
  /** The name the server stores and the site shows. */
  displayName: string;
  /** An analyst's brief, as the portfolio manager wrote it; empty for the fixed agents. */
  brief: string;
}

const fixedSchema = z.strictObject({
  id: z.string().regex(/^[a-z][a-z0-9-]*$/),
  role: z.enum(["pm", "risk"]),
  name: z.string().min(1),
  displayName: z.string().min(1),
});

/** The fixed agents of every team session, from `roster.json`: the portfolio manager and the risk officer. */
export const FIXED_AGENTS: readonly TeamAgent[] = z
  .array(fixedSchema)
  .parse(rosterData)
  .map((agent) => ({ ...agent, brief: "" }));

export function fixedAgent(role: "pm" | "risk"): TeamAgent {
  const agent = FIXED_AGENTS.find((candidate) => candidate.role === role);
  if (!agent)
    throw new Error(`roster.json has no agent with the role ${role}.`);
  return agent;
}

/** `<id>: <Name>`, how a tool description lists a colleague. */
export function colleagueLine(agent: TeamAgent): string {
  return `${agent.id}: ${agent.name}`;
}

/** An agent of the team, as the server returns it when the team session opens. */
export interface TeamAgentInfo {
  id: string;
  role: string;
  name: string;
  brief: string;
}

/** An analyst that the portfolio manager hired, built from what the server returned. */
export function analystAgent(agent: Omit<TeamAgentInfo, "role">): TeamAgent {
  return {
    id: agent.id,
    role: "analyst",
    name: agent.name,
    displayName: agent.name,
    brief: agent.brief,
  };
}

/**
 * The team of a runner process. Every part of the runner reads it live. It
 * holds the fixed agents and the analysts that the server holds: they are
 * loaded when the team session opens, and a hire or a dismissal changes
 * them during the team session. A dismissed agent is no longer on the
 * team, but its name stays known, because the message log and a turn that
 * was already running still name it.
 */
export class Roster {
  readonly #known = new Map<string, TeamAgent>();
  readonly #gone = new Set<string>();
  /** Analysts that `forOpen` sends when the team session opens. They are the team of a scenario's made-up past, never a hire. */
  readonly #seeded: readonly TeamAgent[];

  constructor({ seeded = [] }: { seeded?: readonly TeamAgent[] } = {}) {
    this.#seeded = seeded;
    for (const agent of FIXED_AGENTS) this.#known.set(agent.id, agent);
  }

  /** The agents on the team now: the fixed agents, then the analysts in the order they joined. */
  get agents(): readonly TeamAgent[] {
    return [...this.#known.values()].filter(
      (agent) => !this.#gone.has(agent.id),
    );
  }

  /** True when the agent is on the team now. */
  has(id: string): boolean {
    return this.#known.has(id) && !this.#gone.has(id);
  }

  /** True when the agent was dismissed. */
  gone(id: string): boolean {
    return this.#gone.has(id);
  }

  /** Any agent the runner process knows, on the team or dismissed. */
  find(id: string): TeamAgent | undefined {
    return this.#known.get(id);
  }

  /** Like `find`, but throws when the agent is unknown. */
  get(id: string): TeamAgent {
    const agent = this.#known.get(id);
    if (!agent) throw new Error(`There is no agent ${id}.`);
    return agent;
  }

  readonly nameOf = (id: string): string => this.#known.get(id)?.name ?? id;

  pm(): TeamAgent {
    return fixedAgent("pm");
  }

  risk(): TeamAgent {
    return fixedAgent("risk");
  }

  /** What `open_team_session` gets: the fixed agents with the names the site shows, and the seeded analysts. */
  forOpen(): { id: string; role: string; name: string; brief?: string }[] {
    return [...FIXED_AGENTS, ...this.#seeded].map((agent) => ({
      id: agent.id,
      role: agent.role,
      name: agent.displayName,
      ...(agent.role === "analyst" ? { brief: agent.brief } : {}),
    }));
  }

  /** When the team session opens: loads the team that the server holds and the names of the analysts who were dismissed. */
  load(
    team: readonly TeamAgentInfo[],
    former: readonly { id: string; name: string }[],
  ): void {
    for (const agent of [...this.#known.values()]) {
      if (agent.role === "analyst") this.#known.delete(agent.id);
    }
    this.#gone.clear();
    for (const agent of team) {
      if (agent.role === "analyst") this.join(analystAgent(agent));
    }
    for (const { id, name } of former) {
      this.#known.set(id, analystAgent({ id, name, brief: "" }));
      this.#gone.add(id);
    }
  }

  join(agent: TeamAgent): void {
    this.#known.set(agent.id, agent);
    this.#gone.delete(agent.id);
  }

  leave(id: string): void {
    if (this.#known.has(id)) this.#gone.add(id);
  }
}
