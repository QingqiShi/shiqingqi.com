import { randomUUID } from "node:crypto";
import type { SDKUserMessage } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";
import type { MidTurn, MidTurnMessage } from "./types.ts";

const ofTheAgent = { parent_tool_use_id: z.null() };
const blocks = z.array(z.object({ type: z.string() }).loose());

/** The messages of an agent session that the feed follows. The SDK does not type `command_lifecycle`. */
const frameSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("assistant"),
    ...ofTheAgent,
    message: z.object({ content: blocks }),
  }),
  z.object({
    type: z.literal("user"),
    ...ofTheAgent,
    message: z.object({ content: z.union([z.string(), blocks]) }),
  }),
  z.object({
    type: z.literal("command_lifecycle"),
    state: z.string(),
    command_uuid: z.string(),
  }),
  z.object({
    type: z.literal("result"),
    subtype: z.string(),
    result: z.string().optional(),
    user_message_uuids: z.array(z.string()).optional(),
  }),
]);
const toolUse = z.object({ type: z.literal("tool_use"), id: z.string() });
const toolResult = z.object({
  type: z.literal("tool_result"),
  tool_use_id: z.string(),
});

/**
 * The input of one attempt of a turn: the turn's message, then the
 * messages that reach the agent while it works. A message goes in only
 * while one of the agent's tool calls runs, with priority `next`, so that
 * the agent process gives it to the model as soon as its tool calls end,
 * in the same turn. It counts as delivered once the agent process starts
 * it (`command_lifecycle`) or a result names it (`user_message_uuids`).
 *
 * A message that goes in just as the model ends its turn without another
 * tool call starts a turn of its own in the agent process, with a result of
 * its own. So the input ends only at a result after which no message is
 * waiting. The SDK then ends the agent session once it is idle, which can
 * be after more results, for example when a subagent that ran in the
 * background ends. What the agent says is the last result's text, joined
 * to the texts before it while each result came after a message that was
 * still waiting.
 */
export class MidTurnFeed {
  readonly #prompt: string;
  readonly #midTurn: MidTurn;
  readonly #onPush: (message: MidTurnMessage) => void;
  readonly #toolCalls = new Set<string>();
  readonly #waiting = new Map<string, MidTurnMessage>();
  readonly #queue: SDKUserMessage[] = [];
  #texts: string[] | undefined;
  #leftWaiting = false;
  #wakeInput: (() => void) | undefined;
  #ended = false;

  constructor(
    prompt: string,
    midTurn: MidTurn,
    onPush: (message: MidTurnMessage) => void,
  ) {
    this.#prompt = prompt;
    this.#midTurn = midTurn;
    this.#onPush = onPush;
  }

  /** The `prompt` of the attempt's `query`. */
  async *input(): AsyncGenerator<SDKUserMessage, void> {
    yield userMessage(this.#prompt);
    while (!this.#ended) {
      const next = this.#queue.shift();
      if (next !== undefined) {
        yield next;
        continue;
      }
      await new Promise<void>((resolve) => {
        this.#wakeInput = resolve;
      });
    }
  }

  /** A message may have arrived for the agent. */
  offer(): void {
    if (this.#ended || this.#toolCalls.size === 0) return;
    const message = this.#midTurn.take();
    if (message === undefined) return;
    const pushed = userMessage(message.text, "next");
    this.#waiting.set(pushed.uuid ?? "", message);
    this.#onPush(message);
    this.#queue.push(pushed);
    this.#wakeInput?.();
  }

  /** Follows one message of the agent session. */
  read(message: unknown): void {
    const parsed = frameSchema.safeParse(message);
    if (!parsed.success) return;
    const frame = parsed.data;
    switch (frame.type) {
      case "assistant":
        for (const block of frame.message.content) {
          const call = toolUse.safeParse(block);
          if (call.success) this.#toolCalls.add(call.data.id);
        }
        this.offer();
        return;
      case "user":
        if (typeof frame.message.content === "string") return;
        for (const block of frame.message.content) {
          const ended = toolResult.safeParse(block);
          if (ended.success) this.#toolCalls.delete(ended.data.tool_use_id);
        }
        return;
      case "command_lifecycle":
        if (frame.state === "started") this.#delivered(frame.command_uuid);
        return;
      case "result": {
        for (const uuid of frame.user_message_uuids ?? []) {
          this.#delivered(uuid);
        }
        this.#toolCalls.clear();
        if (frame.subtype === "success") {
          const text = frame.result ?? "";
          if (!this.#leftWaiting || this.#texts === undefined) {
            this.#texts = [text];
          } else if (text.trim() !== "") {
            this.#texts.push(text);
          }
        }
        this.#leftWaiting = this.#waiting.size > 0;
        if (!this.#leftWaiting) this.#endInput();
        return;
      }
    }
  }

  /** What the agent said in the attempt, as its results gave it. Undefined before the first result that is a success. */
  said(): string | undefined {
    return this.#texts?.join("\n\n");
  }

  /** Ends the input. A message that went in and was not delivered waits for the agent's next turn. */
  close(): void {
    this.#endInput();
    for (const message of this.#waiting.values()) message.returned();
    this.#waiting.clear();
  }

  #endInput(): void {
    this.#ended = true;
    this.#wakeInput?.();
  }

  #delivered(uuid: string): void {
    const message = this.#waiting.get(uuid);
    if (message === undefined) return;
    this.#waiting.delete(uuid);
    message.delivered();
  }
}

function userMessage(text: string, priority?: "next"): SDKUserMessage {
  return {
    type: "user",
    message: { role: "user", content: text },
    parent_tool_use_id: null,
    uuid: randomUUID(),
    ...(priority === undefined ? {} : { priority }),
  };
}
