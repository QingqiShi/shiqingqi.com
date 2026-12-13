import { randomUUID } from "node:crypto";
import type { SDKUserMessage } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";

const resultSchema = z.object({
  type: z.literal("result"),
  subtype: z.string(),
  result: z.string().optional(),
});

/**
 * The input of one attempt of a turn: the turn's message alone. The input
 * ends at the first result. The SDK then ends the agent session once it is
 * idle, which can be after more results, for example when a sub-agent that
 * ran in the background ends. What the agent says is the last successful
 * result's text.
 */
export class TurnInput {
  readonly #prompt: string;
  #said: string | undefined;
  #wakeInput: (() => void) | undefined;
  #ended = false;

  constructor(prompt: string) {
    this.#prompt = prompt;
  }

  /** The `prompt` of the attempt's `query`. */
  async *input(): AsyncGenerator<SDKUserMessage, void> {
    yield {
      type: "user",
      message: { role: "user", content: this.#prompt },
      parent_tool_use_id: null,
      uuid: randomUUID(),
    };
    while (!this.#ended) {
      await new Promise<void>((resolve) => {
        this.#wakeInput = resolve;
      });
    }
  }

  /** Follows one message of the agent session. */
  read(message: unknown): void {
    const result = resultSchema.safeParse(message);
    if (!result.success) return;
    if (result.data.subtype === "success") {
      this.#said = result.data.result ?? "";
    }
    this.close();
  }

  /** What the agent said in the attempt. Undefined before the first result that is a success. */
  said(): string | undefined {
    return this.#said;
  }

  /** Ends the input. */
  close(): void {
    this.#ended = true;
    this.#wakeInput?.();
  }
}
