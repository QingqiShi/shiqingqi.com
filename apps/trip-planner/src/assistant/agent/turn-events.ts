import type { ReadStatus } from "#src/assistant/check-attachments.ts";
import type { ResearchCard } from "./research/research-list.ts";
import type { CreatedTrip } from "./trip-view.ts";

/**
 * How a turn ended. `cut_off`: the answer reached the output limit and
 * stopped. `stopped`: the user stopped it.
 */
export type TurnStatus = "ok" | "failed" | "timeout" | "cut_off" | "stopped";

/** What a watcher of a turn sees, in order. `done` is always last. */
export type TurnEvent =
  /** A piece of the assistant's text. */
  | { type: "text"; text: string }
  /** A tool call started or ended. */
  | {
      type: "tool";
      toolCallId: string;
      tool: string;
      state: "start" | "end";
    }
  /** A change that the assistant saved (`applied`, which the user can undo) or proposed (`proposal`, a card to accept or skip). */
  | {
      type: "change";
      changeId: string;
      kind: "applied" | "proposal";
      summary: string;
      dayIds: string[];
      fromFile?: string;
    }
  /** The attachment reader is done with the files of the user's message. */
  | { type: "attachments"; status: ReadStatus; items: number }
  /** A question to the user, with options to tap. */
  | { type: "question"; question: string; options: string[] }
  /** The assistant wrote, deleted or renamed a memory file. */
  | {
      type: "remembered";
      scope: "trip" | "personal";
      path: string;
      action: "written" | "deleted" | "renamed";
      /** The start of the text that was written, on one line. */
      text?: string;
    }
  /** The model read a skill. */
  | { type: "worked" }
  /** A research list came back: these web addresses may now show as links. */
  | { type: "research"; urls: string[] }
  /** Cards of research items, which the server made from the stored lists. */
  | { type: "cards"; changeId: string; cards: ResearchCard[] }
  /** The assistant made the trip, and the conversation now belongs to it. */
  | ({ type: "trip" } & CreatedTrip)
  | { type: "done"; status: TurnStatus };

/**
 * The events of one turn, kept from the start, so that a watcher who joins
 * late, or leaves and returns, still sees all of them. The turn does not
 * need a watcher to run.
 */
export class TurnEvents implements AsyncIterable<TurnEvent> {
  readonly #events: TurnEvent[] = [];
  readonly #waiting = new Set<() => void>();
  #ended = false;

  push(event: TurnEvent): void {
    if (this.#ended) return;
    this.#events.push(event);
    if (event.type === "done") this.#ended = true;
    for (const wake of this.#waiting) wake();
    this.#waiting.clear();
  }

  async *[Symbol.asyncIterator](): AsyncIterator<TurnEvent> {
    let next = 0;
    for (;;) {
      while (next < this.#events.length) {
        yield this.#events[next++];
      }
      if (this.#ended) return;
      await new Promise<void>((resolve) => this.#waiting.add(resolve));
    }
  }
}
