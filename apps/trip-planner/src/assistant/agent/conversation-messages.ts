import type { ModelMessage, TextPart } from "ai";
import "server-only";
import { z } from "zod";
import {
  READ_ITEM_KINDS,
  READ_STATUSES,
  type StoredAttachments,
} from "#src/assistant/check-attachments.ts";
import { changes } from "#src/assistant/store/changes.ts";
import { messages, type NewMessage } from "#src/assistant/store/messages.ts";
import type { DenialReason } from "#src/assistant/types.ts";
import type { Transaction } from "#src/trips/as-viewer.ts";
import { assistantPrompt } from "./assistant-prompt.ts";
import { eventFacts, unquote } from "./plain-line.ts";
import { upgradeStoredMessage } from "./upgrade-stored-message.ts";

/**
 * Something that happened after a turn, such as an accepted card. `text` is
 * written once when it happened, so that the history that the model reads
 * again stays the same to the byte.
 */
export type ConversationEvent =
  | {
      type: "change";
      changeId: string;
      decision: "accepted" | "skipped" | "undone" | "denied";
      /** Why a `denied` change could not apply. Events stored before it existed have none. */
      reason?: DenialReason;
      text: string;
    }
  /** The user tapped a button on a research card, which saved `changeId`. */
  | {
      type: "card";
      changeId: string;
      action: "add" | "backup";
      text: string;
    }
  /** The user changed or deleted a memory file in the memory panel. */
  | {
      type: "memory";
      scope: "trip" | "personal";
      path: string;
      action: "changed" | "deleted";
      text: string;
    }
  /** The model refused the turn that ends here. */
  | { type: "refused_turn"; text: string }
  /** The user stopped the answer before it. */
  | { type: "stopped"; text: string };

export type ConversationEntry =
  | {
      kind: "model";
      seq: number;
      message: ModelMessage;
      /** The files of a user's message, with what the attachment reader found in them. */
      attachments: StoredAttachments | null;
    }
  | { kind: "event"; seq: number; event: ConversationEvent };

/** The value with `found: true` in place of each `foundAt`. */
function withoutAddresses<T>(value: T): T {
  return JSON.parse(JSON.stringify(value), (_key, inner: unknown) => {
    if (typeof inner !== "object" || inner === null || !("foundAt" in inner)) {
      return inner;
    }
    const { foundAt: _address, ...rest } = inner;
    return { ...rest, found: true };
  }) as T;
}

/**
 * A model message, whole, with each part's `providerOptions`: the next turn
 * sends it again as it is. The one exception is the address at which the map
 * found a place, in a tool result: Google does not let it be stored, so the
 * stored result says only that the place was found.
 */
function modelEntry(
  message: ModelMessage,
  attachments?: StoredAttachments,
): NewMessage {
  if (message.role !== "tool") return { kind: "model", message, attachments };
  return {
    kind: "model",
    message: {
      ...message,
      content: message.content.map((part) =>
        part.type === "tool-result" && part.output.type === "json"
          ? {
              ...part,
              output: {
                ...part.output,
                value: withoutAddresses(part.output.value),
              },
            }
          : part,
      ),
    },
    attachments,
  };
}

const nullableText = z.string().nullable();

const storedAttachments: z.ZodType<StoredAttachments> = z.object({
  status: z.enum(READ_STATUSES),
  files: z.array(
    z.object({
      name: z.string(),
      kind: z.enum(["image", "pdf", "text"]),
      size: z.number(),
    }),
  ),
  items: z.array(
    z.object({
      kind: z.enum(READ_ITEM_KINDS),
      title: z.string(),
      date: nullableText,
      time: nullableText,
      endDate: nullableText,
      endTime: nullableText,
      place: nullableText,
      reference: nullableText,
      note: nullableText,
      quote: nullableText,
      file: z.string(),
    }),
  ),
});

function eventEntry(event: ConversationEvent): NewMessage {
  return { kind: "event", message: event };
}

/** Only this module writes the rows, so a look at the shape is enough. */
function isModelMessage(value: unknown): value is ModelMessage {
  return (
    typeof value === "object" &&
    value !== null &&
    "role" in value &&
    "content" in value
  );
}

function isConversationEvent(value: unknown): value is ConversationEvent {
  return (
    typeof value === "object" &&
    value !== null &&
    "type" in value &&
    (value.type === "change" ||
      value.type === "card" ||
      value.type === "memory" ||
      value.type === "refused_turn" ||
      value.type === "stopped") &&
    "text" in value &&
    typeof value.text === "string"
  );
}

/** The messages and events of a conversation of the viewer, in order. */
async function read(
  tx: Transaction,
  conversationId: string,
): Promise<ConversationEntry[]> {
  const rows = await messages.read(tx, conversationId);
  return rows.flatMap((stored): ConversationEntry[] => {
    const row = { ...stored, message: upgradeStoredMessage(stored.message) };
    if (row.kind === "model" && isModelMessage(row.message)) {
      const attachments = storedAttachments.safeParse(row.attachments);
      return [
        {
          kind: "model",
          seq: row.seq,
          message: row.message,
          attachments: attachments.success ? attachments.data : null,
        },
      ];
    }
    if (row.kind === "event" && isConversationEvent(row.message)) {
      return [{ kind: "event", seq: row.seq, event: row.message }];
    }
    throw new Error(`Message ${String(row.seq)} has an unknown shape.`);
  });
}

/**
 * The entries without the turns that the model refused: a history that holds
 * such a turn is refused again. What the user did meanwhile stays.
 */
function withoutRefusedTurns(
  entries: readonly ConversationEntry[],
): ConversationEntry[] {
  const kept: ConversationEntry[] = [];
  for (const entry of entries) {
    if (entry.kind === "event" && entry.event.type === "refused_turn") {
      const start = kept.findLastIndex(
        (each) => each.kind === "model" && each.message.role === "user",
      );
      const turn = kept.splice(start);
      kept.push(...turn.filter((each) => each.kind === "event"));
    }
    kept.push(entry);
  }
  return kept;
}

/**
 * The history that the model reads. The API takes a system message only
 * between a user's message and an answer, so the app's words wait for that
 * place: an event for the next message, and the app's message of a turn that
 * stopped before its answer for the one of the next turn.
 */
function forModel(conversation: readonly ConversationEntry[]): ModelMessage[] {
  const entries = withoutRefusedTurns(conversation);
  const models = entries.filter((entry) => entry.kind === "model");
  const beforeAppMessages = new Set(
    models.filter(
      ({ message }, i) =>
        message.role === "user" && models.at(i + 1)?.message.role !== "system",
    ),
  );
  const said = withoutOpenCalls(
    entries.flatMap((entry): ModelMessage[] => {
      if (entry.kind === "event") {
        return [{ role: "system", content: eventFacts(entry.event.text) }];
      }
      return beforeAppMessages.has(entry)
        ? withAppMessage(entry.message)
        : [entry.message];
    }),
  );
  const history: ModelMessage[] = [];
  let held: string[] = [];
  const speak = () => {
    if (held.length === 0 || history.at(-1)?.role !== "user") return;
    history.push({ role: "system", content: held.join("\n") });
    held = [];
  };
  for (const message of said) {
    if (message.role === "system") {
      held.push(message.content);
      continue;
    }
    if (message.role === "assistant") speak();
    history.push(message);
  }
  speak();
  return history;
}

/** A user's message that was stored with the app's lines in front of its words, as it is stored now. */
function withAppMessage(message: ModelMessage): ModelMessage[] {
  if (message.role !== "user") return [message];
  const parts =
    typeof message.content === "string"
      ? [{ type: "text" as const, text: message.content }]
      : message.content;
  const [first, ...files] = parts;
  if (first.type !== "text") return [message];
  const split = assistantPrompt.splitContext(first.text);
  if (!split) return [message];
  const said = split.rest.trim() === "" ? [] : [{ ...first, text: split.rest }];
  return [
    { ...message, content: [...said, ...files] },
    { role: "system", content: split.context },
  ];
}

/**
 * A call that the output limit cuts is not run and never gets a result. The
 * model cannot read a history with such a call, so the history drops it. An
 * answer itself holds a result only of a tool that the provider ran, which a
 * conversation from before the app stopped using such tools can have.
 */
function withoutOpenCalls(history: ModelMessage[]): ModelMessage[] {
  const ended = new Set(
    history.flatMap((message) =>
      message.role === "tool"
        ? message.content.flatMap((part) =>
            part.type === "tool-result" ? [part.toolCallId] : [],
          )
        : [],
    ),
  );
  return history.flatMap((message): ModelMessage[] => {
    if (message.role !== "assistant" || typeof message.content === "string") {
      return [message];
    }
    const content = message.content.filter(
      (part) =>
        part.type !== "tool-result" &&
        !(part.type === "tool-call" && !ended.has(part.toolCallId)),
    );
    if (content.length === message.content.length) return [message];
    return content.length > 0 ? [{ ...message, content }] : [];
  });
}

/**
 * The provider stores a compacted history as a text part too, marked
 * `compaction`. That is not something anyone said.
 */
function isCompaction(part: Pick<TextPart, "providerOptions">): boolean {
  const options = part.providerOptions;
  return (
    options !== undefined &&
    "anthropic" in options &&
    options.anthropic.type === "compaction"
  );
}

/** Says which parts of a user's message are their own words. The model provider does not read it. */
const WORDS = { trips: { part: "words" } };
const BLOCK = { trips: { part: "block" } };

/** A user's message: their own words, then what the app adds from their files and their earlier conversations. */
function userMessage(words: string, blocks: readonly string[]): ModelMessage {
  return {
    role: "user",
    content: [
      ...(words === ""
        ? []
        : [{ type: "text" as const, text: words, providerOptions: WORDS }]),
      ...blocks.map((text) => ({
        type: "text" as const,
        text,
        providerOptions: BLOCK,
      })),
    ],
  };
}

/** The texts that the user or the assistant said in a message: not the app's blocks. */
function spokenTexts(message: ModelMessage): string[] {
  if (message.role === "tool" || message.role === "system") return [];
  const isUser = message.role === "user";
  if (typeof message.content === "string") {
    return [
      isUser
        ? assistantPrompt.wordsAfterBlocks(message.content)
        : message.content,
    ];
  }
  const texts = message.content.flatMap((part) =>
    part.type === "text" && !isCompaction(part) ? [part] : [],
  );
  if (!isUser) return texts.map(({ text }) => text);
  const marked = texts.filter(
    ({ providerOptions }) => providerOptions && "trips" in providerOptions,
  );
  return marked.length > 0
    ? marked.flatMap(({ text, providerOptions }) =>
        providerOptions?.trips.part === WORDS.trips.part ? [text] : [],
      )
    : texts.flatMap(({ text }, index) =>
        index > 0 && assistantPrompt.isAttachmentBlock(text)
          ? []
          : [assistantPrompt.wordsAfterBlocks(text)],
      );
}

/** Whether a text is an option of the conversation's latest `ask_user` question, as the app sends a tapped option. */
function isOptionTap(
  entries: readonly ConversationEntry[],
  text: string,
): boolean {
  const said = unquote(text).trim();
  for (const entry of entries.toReversed()) {
    if (entry.kind !== "model" || entry.message.role !== "assistant") continue;
    if (typeof entry.message.content === "string") continue;
    const question = entry.message.content.findLast(
      (part) => part.type === "tool-call" && part.toolName === "ask_user",
    );
    if (question?.type !== "tool-call") continue;
    const options: unknown =
      typeof question.input === "object" && question.input !== null
        ? Reflect.get(question.input, "options")
        : null;
    return (
      Array.isArray(options) &&
      options.some(
        (option) =>
          typeof option === "string" && unquote(option).trim() === said,
      )
    );
  }
  return false;
}

/** Whether the conversation holds content that no member wrote: the files of a message, or a research list. */
async function holdsUntrusted(
  tx: Transaction,
  conversationId: string,
  entries: readonly ConversationEntry[],
): Promise<boolean> {
  const attached = entries.some(
    (entry) =>
      entry.kind === "model" && (entry.attachments?.files.length ?? 0) > 0,
  );
  if (attached) return true;
  const rows = await changes.list(tx, conversationId);
  return rows.some(
    (row) => row.conversationId === conversationId && row.kind === "research",
  );
}

/** A conversation as the assistant stores and reads it. */
export const conversationMessages = {
  modelEntry,
  eventEntry,
  read,
  withoutRefusedTurns,
  forModel,
  userMessage,
  isCompaction,
  spokenTexts,
  isOptionTap,
  holdsUntrusted,
};
