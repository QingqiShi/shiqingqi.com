import { callerOf } from "./caller-of.ts";
import type { AgentTool } from "./types.ts";

/** The runner's tool calls that are running now, by agent. */
export class RunningToolCalls {
  readonly #calls = new Map<string, Set<Promise<unknown>>>();

  async track<T>(agentId: string, running: Promise<T>): Promise<T> {
    const calls = this.#calls.get(agentId) ?? new Set();
    this.#calls.set(agentId, calls);
    calls.add(running);
    try {
      return await running;
    } finally {
      calls.delete(running);
    }
  }

  /** Resolves when no tool call of the agent runs. */
  async ended(agentId: string): Promise<void> {
    const calls = this.#calls.get(agentId);
    while (calls !== undefined && calls.size > 0) {
      await Promise.allSettled([...calls]);
    }
  }
}

export interface WrapDeps {
  /** The runner failure that stopped the runner process, or undefined while it runs. */
  error: () => Error | undefined;
  calls: RunningToolCalls;
  /** The agent called the tool; a call of a subagent it started is not counted. */
  called: (name: string) => void;
  /** A failure of the runner: stops every agent session. */
  fail: (error: unknown) => void;
}

/** Wraps a runner tool for an agent session. A call throws at once when the runner has stopped. Otherwise the call is reported and tracked, and a throw from the tool fails the runner. */
export function wrapTool(
  agentId: string,
  given: AgentTool,
  deps: WrapDeps,
): AgentTool {
  return {
    ...given,
    handler: async (input, extra) => {
      const stopped = deps.error();
      if (stopped !== undefined) throw stopped;
      if (callerOf(extra) === "agent") deps.called(given.name);
      try {
        return await deps.calls.track(agentId, given.handler(input, extra));
      } catch (error) {
        // A throw here is a failure of the runner, not an answer for the agent.
        deps.fail(error);
        throw error;
      }
    },
  };
}
