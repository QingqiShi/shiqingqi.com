/** The speaker of the entries that the server writes by itself. */
export const SERVER_SPEAKER = "server";

/** How the message log file names the addressees of what was said to everyone at the meeting. */
export const EVERYONE = "everyone";

/**
 * The kind of entry that the runner puts in the message log for an agent:
 * `note`, what the agent wrote at the end of a turn. Sessions of the former
 * team also hold speech at meetings, private messages, reports and hands.
 */
export type SpokenKind = "note";

/** The kinds of speech at a meeting of the former team, including the kinds that older message logs used. */
const SPEECH = new Set(["said", "statement", "reply"]);

/** One entry of a team session's message log, as the runner reads it back. */
export interface MessageLogLine {
  position: number;
  agent: string;
  kind: string;
  /** The addressees in the order named. */
  toAgents: readonly string[];
  toEveryone: boolean;
  body: string;
}

export function isSpeech(line: Pick<MessageLogLine, "kind">): boolean {
  return SPEECH.has(line.kind);
}

/** True when the entry goes in the message log file in the logs folder, which the agent can read. */
export function onMessageLogFile(
  line: Pick<MessageLogLine, "agent" | "kind">,
): boolean {
  return line.agent === SERVER_SPEAKER || isSpeech(line);
}
