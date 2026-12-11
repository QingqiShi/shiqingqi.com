import type { RunnerEventItem } from "../runner/runner-event-item.ts";
import { agentContextOf, type AgentContext } from "./agent-context-of.ts";

/** What the events of one runner process say about who is busy, folded in order. It holds only JSON, so a server render can hand it to the page. */
export interface ProcessActivity {
  /** The agents in a turn, each with the tool it called last in that turn. */
  working: Readonly<Record<string, string | null>>;
  /** How full each agent's context window is, as the agent's latest `context` event says; an agent that has not responded in the runner process has none. */
  contexts: Readonly<Record<string, AgentContext>>;
  /** When the latest event happened, in epoch milliseconds on the runner's clock; 0 before any. */
  lastAt: number;
}

export const NO_ACTIVITY: ProcessActivity = {
  working: {},
  contexts: {},
  lastAt: 0,
};

/** The activity once `events`, which follow the ones folded into `activity`, have happened. A tool call counts only during its agent's turn. */
export function processActivity(
  events: readonly RunnerEventItem[],
  activity: ProcessActivity = NO_ACTIVITY,
): ProcessActivity {
  const working = { ...activity.working };
  const contexts = { ...activity.contexts };
  let { lastAt } = activity;
  for (const { at, agent, event, fields } of events) {
    lastAt = Math.max(lastAt, Date.parse(at));
    if (agent === undefined) continue;
    if (event === "turn_start") working[agent] = null;
    else if (event === "turn_end") Reflect.deleteProperty(working, agent);
    else if (event === "tool" && agent in working) {
      working[agent] = typeof fields.name === "string" ? fields.name : null;
    } else if (event === "context") {
      const context = agentContextOf(fields);
      if (context !== undefined) contexts[agent] = context;
    }
  }
  return { working, contexts, lastAt };
}
