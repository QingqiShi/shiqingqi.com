import { z } from "zod";
import type {
  PromptPart,
  TranscriptEntry,
} from "#src/fund/runner/transcript-entry.ts";

/**
 * The lines of an agent session's transcript that the site shows, as the
 * pinned Claude Code version writes them. The file is internal to Claude
 * Code, so every schema here is loose: a field that a schema does not name
 * is dropped, and a line that does not fit is skipped.
 */
const timestamp = z.iso.datetime({ offset: true });

const textBlock = z.object({ type: z.literal("text"), text: z.string() });
const toolResultBlock = z.object({
  type: z.literal("tool_result"),
  tool_use_id: z.string().min(1),
  content: z
    .union([z.string(), z.array(z.object({ type: z.string() }).loose())])
    .optional(),
  is_error: z.boolean().optional(),
});
const userLine = z.object({
  type: z.literal("user"),
  timestamp,
  isCompactSummary: z.boolean().optional(),
  isMeta: z.boolean().optional(),
  origin: z.object({ kind: z.string() }).loose().optional(),
  message: z.object({
    content: z.union([
      z.string(),
      z.array(z.object({ type: z.string() }).loose()),
    ]),
  }),
});
const assistantLine = z.object({
  type: z.literal("assistant"),
  timestamp,
  isApiErrorMessage: z.boolean().optional(),
  effort: z.string().optional(),
  message: z.object({
    model: z.string().optional(),
    content: z.array(z.object({ type: z.string() }).loose()),
  }),
});
const assistantBlock = z.discriminatedUnion("type", [
  textBlock,
  z.object({ type: z.literal("thinking"), thinking: z.string().optional() }),
  z.object({ type: z.literal("redacted_thinking") }),
  z.object({
    type: z.enum(["tool_use", "server_tool_use"]),
    id: z.string().min(1),
    name: z.string().min(1),
    input: z.json().optional(),
  }),
]);
const attachmentLine = z.object({
  type: z.literal("attachment"),
  timestamp,
  attachment: z.object({
    type: z.string().min(1).max(100),
    /** The text of a message that reached the model during its turn. */
    prompt: z.string().optional(),
  }),
  rendered: z.array(z.object({ content: z.string() })).min(1),
});
const systemLine = z.object({
  type: z.literal("system"),
  timestamp,
  subtype: z.string().min(1).max(100),
  content: z.string(),
});

const REMINDER = /<system-reminder>\n?([\s\S]*?)\n?<\/system-reminder>/g;
const INTERRUPTED = /^\[Request interrupted/;

/** Takes off the `<system-reminder>` tags that Claude Code put around a text, for a quiet line. */
function unwrap(text: string): string {
  return text.replace(REMINDER, "$1").trim();
}

/** A tool's name as the agent knows it: `mcp__fund__bash` is `bash`. */
export function toolName(name: string): string {
  return name.replace(/^mcp__[^_]+__/, "");
}

function resultText(
  content: z.infer<typeof toolResultBlock>["content"],
): string {
  if (content === undefined) return "";
  if (typeof content === "string") return content;
  return content
    .map((block) => {
      const text = textBlock.safeParse(block);
      return text.success ? text.data.text : `[${block.type}]`;
    })
    .join("\n");
}

export interface NormalizeContext {
  /** The parts of a message that the runner composed for this agent session's agent, looked up by the message's exact text. */
  partsOf: (text: string) => readonly PromptPart[] | undefined;
}

/** A text that the runner sent: as the parts it was composed from, or else as the text itself with Claude Code's reminders set apart. */
function userText(
  text: string,
  base: { line: number; at: string },
  context: NormalizeContext,
): TranscriptEntry[] {
  const parts = context.partsOf(text);
  if (parts !== undefined)
    return [{ ...base, kind: "prompt", parts: [...parts] }];
  if (INTERRUPTED.test(text)) {
    return [{ ...base, kind: "system", label: "interrupted", text }];
  }
  const entries: TranscriptEntry[] = [];
  const own = text.replace(REMINDER, (_, reminder: string) => {
    entries.push({
      ...base,
      kind: "system",
      label: "system_reminder",
      text: reminder.trim(),
    });
    return "";
  });
  if (own.trim() === "") return entries;
  return [
    { ...base, kind: "prompt", parts: [{ kind: "text", text: own.trim() }] },
    ...entries,
  ];
}

function userEntries(
  line: z.infer<typeof userLine>,
  base: { line: number; at: string },
  context: NormalizeContext,
): TranscriptEntry[] {
  const { content } = line.message;
  const blocks =
    typeof content === "string" ? [{ type: "text", text: content }] : content;
  const notification = line.origin?.kind === "task-notification";
  if (line.isCompactSummary === true || line.isMeta === true || notification) {
    const text = blocks
      .flatMap((block) => {
        const parsed = textBlock.safeParse(block);
        return parsed.success ? [parsed.data.text] : [];
      })
      .join("\n\n");
    const label =
      line.isCompactSummary === true
        ? "compaction"
        : notification
          ? "task_notification"
          : "meta";
    return [{ ...base, kind: "system", label, text: unwrap(text) }];
  }
  return blocks.flatMap((block): TranscriptEntry[] => {
    const text = textBlock.safeParse(block);
    if (text.success) return userText(text.data.text, base, context);
    const result = toolResultBlock.safeParse(block);
    if (!result.success) return [];
    return [
      {
        ...base,
        kind: "tool_result",
        toolUseId: result.data.tool_use_id,
        content: resultText(result.data.content),
        isError: result.data.is_error === true,
      },
    ];
  });
}

function assistantEntries(
  line: z.infer<typeof assistantLine>,
  base: { line: number; at: string },
): TranscriptEntry[] {
  const { model } = line.message;
  const written = {
    ...base,
    ...(model === undefined ? {} : { model }),
    ...(line.effort === undefined ? {} : { effort: line.effort }),
  };
  return line.message.content.flatMap((raw): TranscriptEntry[] => {
    const block = assistantBlock.safeParse(raw);
    if (!block.success) return [];
    const { data } = block;
    switch (data.type) {
      case "text":
        if (data.text.trim() === "") return [];
        return line.isApiErrorMessage === true
          ? [{ ...base, kind: "system", label: "api_error", text: data.text }]
          : [{ ...written, kind: "text", text: data.text }];
      case "thinking":
        return [{ ...written, kind: "thinking", text: data.thinking ?? "" }];
      case "redacted_thinking":
        return [{ ...written, kind: "thinking", text: "" }];
      default:
        return [
          {
            ...written,
            kind: "tool_use",
            id: data.id,
            name: toolName(data.name),
            input: data.input ?? {},
          },
        ];
    }
  });
}

/**
 * The entries that one line of an agent session's transcript gives (`line`,
 * counted from 0): the runner's messages, with their parts where the runner
 * composed them, also those that reached the agent during its turn; the
 * agent's text, thinking and tool calls; the tool results; and, as quiet
 * lines, what Claude Code added by itself and the model read (the rendered
 * text of an attachment, a reminder, the summary of a compaction, an
 * interruption). Everything else gives no entry: the requests, the costs,
 * the titles, the account's ids, the system prompt, and a line that does
 * not parse.
 */
export function normalizeLine(
  raw: string,
  line: number,
  context: NormalizeContext,
): TranscriptEntry[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  const user = userLine.safeParse(parsed);
  if (user.success) {
    return userEntries(user.data, { line, at: user.data.timestamp }, context);
  }
  const assistant = assistantLine.safeParse(parsed);
  if (assistant.success) {
    return assistantEntries(assistant.data, {
      line,
      at: assistant.data.timestamp,
    });
  }
  const attachment = attachmentLine.safeParse(parsed);
  if (attachment.success) {
    const { prompt } = attachment.data.attachment;
    const parts = prompt === undefined ? undefined : context.partsOf(prompt);
    if (parts !== undefined) {
      return [
        {
          line,
          at: attachment.data.timestamp,
          kind: "prompt",
          midTurn: true,
          parts: [...parts],
        },
      ];
    }
    const text = unwrap(
      attachment.data.rendered.map((part) => part.content).join("\n\n"),
    );
    return text === ""
      ? []
      : [
          {
            line,
            at: attachment.data.timestamp,
            kind: "system",
            label: attachment.data.attachment.type,
            text,
          },
        ];
  }
  const system = systemLine.safeParse(parsed);
  if (system.success) {
    return [
      {
        line,
        at: system.data.timestamp,
        kind: "system",
        label: system.data.subtype,
        text: system.data.content,
      },
    ];
  }
  return [];
}

function cleanJson(value: unknown, clean: (text: string) => string): unknown {
  if (typeof value === "string") return clean(value);
  if (Array.isArray(value)) return value.map((item) => cleanJson(item, clean));
  if (typeof value === "object" && value !== null) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        clean(key),
        cleanJson(item, clean),
      ]),
    );
  }
  return value;
}

function cleanPart(
  part: PromptPart,
  clean: (text: string) => string,
): PromptPart {
  if (
    part.kind === "private_message" ||
    part.kind === "report" ||
    part.kind === "said"
  ) {
    return { ...part, text: clean(part.text), body: clean(part.body) };
  }
  return { ...part, text: clean(part.text) };
}

/** The entry with `clean` run over every text in it, the keys and values of a tool's input included. */
export function cleanEntry(
  entry: TranscriptEntry,
  clean: (text: string) => string,
): TranscriptEntry {
  switch (entry.kind) {
    case "prompt":
      return {
        ...entry,
        parts: entry.parts.map((part) => cleanPart(part, clean)),
      };
    case "tool_use":
      return {
        ...entry,
        name: clean(entry.name),
        input: z.json().parse(cleanJson(entry.input, clean)),
      };
    case "tool_result":
      return { ...entry, content: clean(entry.content) };
    case "system":
      return { ...entry, label: clean(entry.label), text: clean(entry.text) };
    default:
      return { ...entry, text: clean(entry.text) };
  }
}
