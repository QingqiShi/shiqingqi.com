import type { TripsDb } from "#src/db/types.ts";
import { ToolDenied } from "./agent-tool.ts";
import type { Researcher } from "./research/research-agent.ts";
import type { TurnEvent } from "./turn-events.ts";

/**
 * Tracks whether a turn holds content that no member wrote in their own
 * words, such as a long paste, an attachment or a page from the web. Once a
 * turn is tainted, it stays tainted: it can only propose changes, and it
 * writes no memory.
 */
export class TurnTrust {
  #reason: string | null = null;

  /** Why the turn is tainted, or null while it is not. */
  get reason(): string | null {
    return this.#reason;
  }

  get tainted(): boolean {
    return this.#reason !== null;
  }

  /** Marks the turn as tainted. The first reason stays. */
  taint(reason: string): void {
    this.#reason ??= reason;
  }

  #memoryHeld = false;

  /**
   * Whether memory is read-only in a turn that is not tainted. It is when
   * the turn's message is a tapped option, which the model wrote, and the
   * conversation holds content that no member wrote. Changes to the trip stay
   * allowed.
   */
  get memoryHeld(): boolean {
    return this.#memoryHeld;
  }

  holdMemory(): void {
    this.#memoryHeld = true;
  }
}

/** What the tools of one turn act on, and as whom. */
export interface TurnContext {
  db: TripsDb;
  /** The user: every read and write runs as this user. */
  userId: string;
  /** Null in a conversation that starts a new trip, until `create_trip` makes it. */
  tripId: string | null;
  conversationId: string;
  turnId: string;
  trust: TurnTrust;
  emit: (event: TurnEvent) => void;
  /** What the user wrote in this turn: the only source of links for the research sub-agent. */
  memberText: string;
  researcher: Researcher;
  /** The names of the files attached in this conversation: a proposal can name one as its source. */
  attachmentNames: ReadonlySet<string>;
  /** Aborts when the turn runs out of time, or the user stops it. */
  signal: AbortSignal;
}

export const NO_TRIP =
  "There is no trip yet: this conversation starts a new one. Make it with create_trip first.";

/** The id of the turn's trip. Throws a denial, which the model reads, when there is no trip yet. */
export function tripOf(context: TurnContext): string {
  if (context.tripId === null) throw new ToolDenied(NO_TRIP);
  return context.tripId;
}
