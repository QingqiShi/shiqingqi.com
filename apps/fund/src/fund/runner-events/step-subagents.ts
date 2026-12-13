/** A sub-agent at work, as the runner events say. */
export interface Subagent {
  /** The id of the call of the Agent tool that started it. */
  id: string;
  /** The agent that started it. */
  agent: string;
  /** Its kind, such as `researcher`. */
  type: string;
  /** The few words that name its task. */
  about: string;
  /** The tool it called last; null before its first call. */
  tool: string | null;
}

/** The sub-agents at work, by id, in the order they began. It holds only JSON, so a server render can hand it to the page. */
export type Subagents = Readonly<Record<string, Subagent>>;

/** One runner event, with the fields that sub-agents need. */
export interface SubagentStep {
  agent: string | null;
  event: string;
  fields: Readonly<Record<string, unknown>>;
}

/**
 * The sub-agents at work once `step` has happened. A sub-agent leaves at its
 * end, and also when the turn of the agent that started it starts or ends,
 * since no sub-agent outlives the turn, and at the end of the team session.
 */
export function stepSubagents(
  subagents: Subagents,
  { agent, event, fields }: SubagentStep,
): Subagents {
  if (event === "day_close") return {};
  if (agent === null) return subagents;
  const id = typeof fields.subagent === "string" ? fields.subagent : null;
  if (event === "turn_start" || event === "turn_end") {
    return Object.fromEntries(
      Object.entries(subagents).filter(([, each]) => each.agent !== agent),
    );
  }
  if (event === "subagent_start" && id !== null) {
    return {
      ...subagents,
      [id]: {
        id,
        agent,
        type: typeof fields.type === "string" ? fields.type : "",
        about: typeof fields.about === "string" ? fields.about : "",
        tool: null,
      },
    };
  }
  const known = id === null ? undefined : subagents[id];
  if (known === undefined) return subagents;
  if (event === "subagent_tool") {
    const tool = typeof fields.name === "string" ? fields.name : null;
    return { ...subagents, [known.id]: { ...known, tool } };
  }
  if (event === "subagent_end") {
    return Object.fromEntries(
      Object.entries(subagents).filter(([key]) => key !== known.id),
    );
  }
  return subagents;
}
