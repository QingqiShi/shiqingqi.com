import type { PromptPart } from "#src/fund/runner/transcript-entry.ts";
import type { MidTurn, MidTurnMessage, Turn } from "./types.ts";

interface MidTurnsDeps {
  /** The messages for the agent that were not delivered to it, less those at `held`. */
  messages: (
    turn: Turn,
    held: ReadonlySet<number>,
  ) => { text: string; parts: PromptPart[]; positions: number[] } | undefined;
  /** The agent got the messages at `positions` in `turn`. */
  delivered: (turn: Turn, positions: readonly number[]) => void;
}

/** The messages that reach the agents during their turns (`MidTurn`). */
export class MidTurns {
  readonly #deps: MidTurnsDeps;
  readonly #listeners = new Map<string, () => void>();

  constructor(deps: MidTurnsDeps) {
    this.#deps = deps;
  }

  /** Tells the agent sessions that listen that a message may have arrived. */
  arrived(): void {
    for (const listener of [...this.#listeners.values()]) listener();
  }

  /** The messages that reach the agent during `turn`, until the turn ends. */
  of(turn: Turn): MidTurn {
    const agentId = turn.agent.id;
    const held = new Set<number>();
    const release = (positions: readonly number[]) => {
      for (const position of positions) held.delete(position);
    };
    return {
      listen: (listener) => {
        this.#listeners.set(agentId, listener);
        return () => {
          if (this.#listeners.get(agentId) === listener) {
            this.#listeners.delete(agentId);
          }
        };
      },
      take: (): MidTurnMessage | undefined => {
        const found = this.#deps.messages(turn, held);
        if (found === undefined) return undefined;
        const { text, parts, positions } = found;
        for (const position of positions) held.add(position);
        return {
          text,
          parts,
          delivered: () => {
            release(positions);
            this.#deps.delivered(turn, positions);
          },
          returned: () => {
            release(positions);
          },
        };
      },
    };
  }
}
