import { z } from "zod";

/** The version of the entries below, which every chunk names. */
export const TRANSCRIPT_VERSION = 2;

/** An agent session's id, as Claude Code names its transcript; it goes into a Blob pathname. */
export const agentSessionId = z.string().regex(/^[0-9A-Za-z-]{1,64}$/);

const agentId = z.string().min(1).max(200);

/**
 * A part of a turn's message, as the program composed it: its opening note
 * of the runner process, a heading, what a colleague sent or said (with the sender and
 * the addressees), the hands that are up, a line of the program, or text
 * that the program did not describe.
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
    /** What the colleague wrote, without the line in front of it. */
    body: z.string(),
  }),
]);

export type PromptPart = z.infer<typeof promptPart>;

const base = {
  /** The line of the agent session's transcript that the entry comes from, from 0. */
  line: z.number().int().min(0).max(2_147_483_647),
  at: z.iso.datetime({ offset: true }),
};

/**
 * One entry of an agent's transcript: what the program sent it (`prompt`),
 * what it wrote (`text`), thought (`thinking`, empty when the model did not
 * show it) and called (`tool_use`), what a call gave (`tool_result`), and
 * what the agent process put in by itself (`system`: reminders, the
 * summary of a compaction, an interruption).
 */
export const transcriptEntry = z.discriminatedUnion("kind", [
  z.strictObject({
    ...base,
    kind: z.literal("prompt"),
    parts: z.array(promptPart).max(10_000),
  }),
  z.strictObject({ ...base, kind: z.literal("text"), text: z.string() }),
  z.strictObject({ ...base, kind: z.literal("thinking"), text: z.string() }),
  z.strictObject({
    ...base,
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
    /** What put it in, such as `total_tokens_reminder` or `compaction`. */
    label: z.string().min(1).max(100),
    text: z.string(),
  }),
]);

export type TranscriptEntry = z.infer<typeof transcriptEntry>;

/** The most bytes of JSON that one chunk carries, well under the body limit of a function. */
export const CHUNK_BYTES = 1_000_000;
