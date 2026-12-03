import type { SeatTool } from "./types.ts";

/** The tool calls of the program that run now, by seat. */
export class RunningToolCalls {
  readonly #calls = new Map<string, Set<Promise<unknown>>>();

  async track<T>(seatId: string, running: Promise<T>): Promise<T> {
    const calls = this.#calls.get(seatId) ?? new Set();
    this.#calls.set(seatId, calls);
    calls.add(running);
    try {
      return await running;
    } finally {
      calls.delete(running);
    }
  }

  /** Resolves when no tool call of the seat runs. */
  async ended(seatId: string): Promise<void> {
    const calls = this.#calls.get(seatId);
    while (calls !== undefined && calls.size > 0) {
      await Promise.allSettled([...calls]);
    }
  }
}

export interface WrapDeps {
  /** The failure of the program that stopped the run, if it stopped. */
  error: () => Error | undefined;
  calls: RunningToolCalls;
  /** The seat called the tool. */
  called: (name: string) => void;
  /** A failure of the program: every session stops. */
  fail: (error: unknown) => void;
}

/** A tool of the program, as a session calls it. */
export function wrapTool(
  seatId: string,
  given: SeatTool,
  deps: WrapDeps,
): SeatTool {
  return {
    ...given,
    handler: async (input, extra) => {
      const stopped = deps.error();
      if (stopped !== undefined) throw stopped;
      deps.called(given.name);
      try {
        return await deps.calls.track(seatId, given.handler(input, extra));
      } catch (error) {
        // A throw here is the program's own failure, not an answer for the seat.
        deps.fail(error);
        throw error;
      }
    },
  };
}
