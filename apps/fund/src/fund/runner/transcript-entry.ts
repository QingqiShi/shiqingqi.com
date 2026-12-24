import { z } from "zod";

/** The version of the entry format below. Every chunk names it. */
export const TRANSCRIPT_VERSION = 4;
/** The version before it, whose entries also fit the format below: it had no `model` and no `effort`. */
export const TRANSCRIPT_VERSION_WITHOUT_MODEL = 3;

/** An agent session's id, which is the name Claude Code gives its transcript. It becomes part of a Blob pathname. */
export const agentSessionId = z.string().regex(/^[0-9A-Za-z-]{1,64}$/);

/** The id of the call of the Agent tool that started a sub-agent. It names the sub-agent wherever the site shows it, and becomes part of a Blob pathname. */
export const subagentId = z.string().regex(/^toolu_[0-9A-Za-z_-]{1,64}$/);

const agentId = z.string().min(1).max(200);

/**
 * A part of the message that starts a turn, as the runner composed it.
 * `note` is the agent's note for its first turn in the runner process,
 * `heading` is a heading, and `private_message`, `report` and `said` are
 * what a colleague sent or said, with the sender and the addressees. `hands`
 * is the hands that are up, `program` is a line that the runner wrote, and
 * `text` is text that the runner did not label.
 */
export const promptPart = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.enum(["note", "heading", "hands", "program", "text"]),
    text: z.string(),
  }),
  z.strictObject({
    kind: z.enum(["private_message", "report", "said"]),
    text: z.string(),
    agent: agentId,
    to: z.array(agentId).max(100),
    toEveryone: z.boolean(),
    /** What the colleague wrote, without the line that introduces it. */
    body: z.string(),
  }),
]);

export type PromptPart = z.infer<typeof promptPart>;

const base = {
  /** The line of the agent session's transcript that the entry comes from, counted from 0. */
  line: z.number().int().min(0).max(2_147_483_647),
  at: z.iso.datetime({ offset: true }),
};

const written = {
  ...base,
  /** The id of the model that wrote it. */
  model: z.string().min(1).max(100).optional(),
  /** The thinking effort that the model ran at. */
  effort: z.string().min(1).max(20).optional(),
};

/**
 * One entry of an agent's transcript. `prompt` is what the runner sent the
 * agent; `midTurn` marks one that reached the agent when a tool call of its
 * ended, so it began no turn. `text` is what the agent wrote, `thinking` is
 * what it thought (empty when the model did not show it), and `tool_use` is
 * a tool call. `tool_result` is what a call returned, and `system` is what
 * the agent process added by itself: reminders, the summary of a compaction,
 * or an interruption.
 */
export const transcriptEntry = z.discriminatedUnion("kind", [
  z.strictObject({
    ...base,
    kind: z.literal("prompt"),
    midTurn: z.literal(true).optional(),
    parts: z.array(promptPart).max(10_000),
  }),
  z.strictObject({ ...written, kind: z.literal("text"), text: z.string() }),
  z.strictObject({ ...written, kind: z.literal("thinking"), text: z.string() }),
  z.strictObject({
    ...written,
    kind: z.literal("tool_use"),
    id: z.string().min(1).max(200),
    name: z.string().min(1).max(200),
    input: z.json(),
  }),
  z.strictObject({
    ...base,
    kind: z.literal("tool_result"),
    toolUseId: z.string().min(1).max(200),
    content: z.string(),
    isError: z.boolean(),
  }),
  z.strictObject({
    ...base,
    kind: z.literal("system"),
    /** What added it, such as `total_tokens_reminder` or `compaction`. */
    label: z.string().min(1).max(100),
    text: z.string(),
  }),
]);

export type TranscriptEntry = z.infer<typeof transcriptEntry>;

/** The most bytes of JSON in one chunk. It is well under the request body limit of a serverless function. */
export const CHUNK_BYTES = 1_000_000;
