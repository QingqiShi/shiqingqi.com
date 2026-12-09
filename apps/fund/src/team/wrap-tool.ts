import { callerOf } from "./caller-of.ts";
import type { AgentTool } from "./types.ts";

/** The tool calls of the program that run now, by agent. */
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
  /** The failure of the program that stopped the runner process, if it stopped. */
  error: () => Error | undefined;
  calls: RunningToolCalls;
  /** The agent called the tool; a call of a subagent it started is not counted. */
  called: (name: string) => void;
  /** A failure of the program: every agent session stops. */
  fail: (error: unknown) => void;
}

/** A tool of the program, as an agent session calls it. */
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
        // A throw here is the program's own failure, not an answer for the agent.
        deps.fail(error);
        throw error;
      }
    },
  };
}
