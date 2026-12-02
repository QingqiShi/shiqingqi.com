import type { SeatTool, Turn } from "./types.ts";

/** The tools that only show that a seat wants to speak: calling them is still listening. */
const HAND_TOOLS = new Set(["raise_hand", "lower_hand"]);

/** The tools of the meeting: calling only these is no work of the seat's own. */
const MEETING_TOOLS = new Set(["speak", ...HAND_TOOLS]);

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
  /** The seat's turn now. */
  current: () => Turn | undefined;
  calls: RunningToolCalls;
  /** The seat called the tool (for the timeline). */
  called: (name: string) => void;
  /** The turn has gone off to work: the room's moment to react is over for it. */
  calledWork: (turn: Turn | undefined) => void;
  /** The turn called a tool other than the meeting's. */
  worked: (turn: Turn | undefined) => void;
  /** The answer with what the seat was not shown yet under `Meanwhile:`. */
  meanwhile: <T extends { content: unknown[] }>(
    turn: Turn,
    result: T,
  ) => Promise<T>;
  /** A failure of the program: every session stops. */
  fail: (error: unknown) => void;
}

/** A tool of the program, with the timeline, the room's wait and `Meanwhile:`. */
export function wrapTool(
  seatId: string,
  given: SeatTool,
  deps: WrapDeps,
): SeatTool {
  const hand = HAND_TOOLS.has(given.name);
  return {
    ...given,
    handler: async (input, extra) => {
      const stopped = deps.error();
      if (stopped !== undefined) throw stopped;
      const turn = deps.current();
      const attempt = turn?.failedAttempts;
      deps.called(given.name);
      if (!hand) deps.calledWork(turn);
      if (!MEETING_TOOLS.has(given.name)) deps.worked(turn);
      try {
        const result = await deps.calls.track(
          seatId,
          given.handler(input, extra),
        );
        // The run can fail, the session end, or its attempt fail, while the tool runs.
        if (
          turn === undefined ||
          turn.sessionDone ||
          turn.failedAttempts !== attempt ||
          deps.error() !== undefined
        ) {
          return result;
        }
        return await deps.meanwhile(turn, result);
      } catch (error) {
        // A throw here is the program's own failure, not an answer for the seat.
        deps.fail(error);
        throw error;
      }
    },
  };
}
