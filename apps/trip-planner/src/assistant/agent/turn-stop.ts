import type { TextPart } from "ai";
import "server-only";
import { describeError } from "#src/assistant/describe-error.ts";
import { conversations } from "#src/assistant/store/conversations.ts";
import type { NewMessage } from "#src/assistant/store/messages.ts";
import type { TripsDb } from "#src/db/types.ts";
import { asViewer, type Transaction } from "#src/trips/as-viewer.ts";
import { conversationMessages } from "./conversation-messages.ts";
import type { TurnContext } from "./turn-context.ts";

const POLL_MS = 1000;

export const STOPPED_EVENT =
  "The user stopped the assistant's answer before it was finished. Changes that were saved before that stay saved; the rest was not done. Do not go on with it unless the user asks.";

/** What a tool call gives after the stop. */
export const TURN_STOPPED = "This answer was stopped, so the call did nothing.";

class StoppedByUser extends Error {
  constructor() {
    super("The user stopped the turn.");
    this.name = "StoppedByUser";
  }
}

/** Whether a signal aborted because the user stopped the turn, and not because its time ended. */
export function stoppedByUser(signal: AbortSignal): boolean {
  return signal.reason instanceof StoppedByUser;
}

/**
 * Whether the turn may start no more tools. It reads the stored stop
 * request, so that a tool does not start once the stop is stored, even if the
 * turn has not found it yet.
 */
export async function hasStopped(
  tx: Transaction,
  context: TurnContext,
): Promise<boolean> {
  return (
    context.signal.aborted ||
    (await conversations.turnStopped(
      tx,
      context.conversationId,
      context.turnId,
    ))
  );
}

/**
 * Handles the user's stop of one running turn. The stop request can reach a
 * different server than the one that runs the turn, so the turn polls the
 * database for it.
 *
 * While the model writes, a stop aborts the model. While tools run, the stop
 * is passed to them and the turn ends after their step: aborting then would
 * leave the model's calls without results in the history.
 */
export class TurnStop {
  readonly #requested = new AbortController();
  readonly #model = new AbortController();
  readonly #texts: { step: number; id: string; text: string }[] = [];
  #modelWrites = true;
  #endedAfterTools = false;
  #watching = true;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #step = 0;
  #storedSteps = 0;

  constructor(turn: {
    db: TripsDb;
    userId: string;
    conversationId: string;
    turnId: string;
  }) {
    const poll = async () => {
      try {
        const stopped = await asViewer(turn.db, turn.userId, (tx) =>
          conversations.turnStopped(tx, turn.conversationId, turn.turnId),
        );
        if (stopped) {
          this.#stop();
          return;
        }
      } catch (error) {
        console.error(
          "The assistant turn could not check for a stop:",
          describeError(error),
        );
      }
      this.#schedule(poll);
    };
    this.#schedule(poll);
  }

  /** For the tools and sub-agents of the turn. */
  get signal(): AbortSignal {
    return this.#requested.signal;
  }

  /** For the model of the turn. */
  get modelSignal(): AbortSignal {
    return this.#model.signal;
  }

  /** Whether the stop cut the model while it wrote. */
  get cutModel(): boolean {
    return this.#model.signal.aborted;
  }

  /** Whether the stop, and nothing else, ended the turn. */
  get endedTurn(): boolean {
    return this.cutModel || this.#endedAfterTools;
  }

  /** Called when the model starts a step. `storedSteps` is how many earlier steps are stored. */
  modelStarts(storedSteps: number): void {
    this.#storedSteps = storedSteps;
    this.#modelWrites = true;
    if (this.signal.aborted) this.#model.abort();
  }

  /** Called when the model has written its whole step. Its tools run next, or the turn is done. */
  modelEnds(): void {
    this.#modelWrites = false;
  }

  /** A stop condition of the model's loop. */
  readonly afterTools = (): boolean => {
    this.#endedAfterTools = this.signal.aborted;
    return this.#endedAfterTools;
  };

  /** A piece of text that the user saw. */
  addText(id: string, text: string): void {
    const last = this.#texts.at(-1);
    if (last?.step === this.#step && last.id === id) last.text += text;
    else this.#texts.push({ step: this.#step, id, text });
  }

  stepEnds(): void {
    this.#step += 1;
  }

  /**
   * The entries that end a stopped turn's history: the text that the user
   * saw from the step that the stop cut, then the stop event.
   */
  entries(): NewMessage[] {
    const seen: TextPart[] = this.#texts.flatMap(({ step, text }) =>
      step >= this.#storedSteps && text.trim() !== ""
        ? [{ type: "text", text: text.trimEnd() }]
        : [],
    );
    return [
      ...(this.cutModel && seen.length > 0
        ? [
            conversationMessages.modelEntry({
              role: "assistant",
              content: seen,
            }),
          ]
        : []),
      conversationMessages.eventEntry({ type: "stopped", text: STOPPED_EVENT }),
    ];
  }

  endWatch(): void {
    this.#watching = false;
    clearTimeout(this.#timer);
  }

  #stop(): void {
    this.#requested.abort(new StoppedByUser());
    if (this.#modelWrites) this.#model.abort();
  }

  #schedule(poll: () => Promise<void>): void {
    if (!this.#watching) return;
    this.#timer = setTimeout(() => {
      void poll();
    }, POLL_MS);
  }
}
