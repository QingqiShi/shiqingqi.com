/** The speaker of the entries that the server writes by itself. */
export const SERVER_SPEAKER = "server";

/** How the message log file names the addressees of what was said to everyone at the meeting. */
export const EVERYONE = "everyone";

/**
 * The kinds of entry that the agents put in the message log. `said` is
 * speech to everyone at a meeting. `private_message` goes to colleagues.
 * `report` is what an analyst or the risk officer wrote at the end of a turn
 * of work, for the portfolio manager. `note` is what any other turn wrote at
 * its end. `hand` and `hand_down` are a hand raised or lowered.
 * `meeting_start` and `meeting_end` mark the start and the end of a meeting
 * of the portfolio manager.
 */
export type SpokenKind =
  | "said"
  | "private_message"
  | "report"
  | "note"
  | "hand"
  | "hand_down"
  | "meeting_start"
  | "meeting_end";

/** What reaches only its addressees: private messages and reports. */
const ADDRESSED = new Set(["private_message", "report"]);

/** The kinds that everyone hears: speech at the meeting, including the kinds that older message logs used. */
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

export const ADDRESSED_HEADING = "Messages for you:";
export const UNDELIVERED_HEADING = "Said at the meeting:";

export function isSpeech(line: Pick<MessageLogLine, "kind">): boolean {
  return SPEECH.has(line.kind);
}

/** True for a private message or a report: an entry that reaches only its addressees. */
export function isAddressed(line: Pick<MessageLogLine, "kind">): boolean {
  return ADDRESSED.has(line.kind);
}

/** An entry queued for the message log, as far as who hears it goes. */
export type QueuedLine = Pick<MessageLogLine, "agent" | "kind" | "toAgents">;

/**
 * True when `agentId` may hear the entry. A private message or a report
 * reaches only its addressees, speech reaches everyone, and nothing else
 * reaches anyone. An agent never hears its own entries, because it said them.
 */
export function hears(line: QueuedLine, agentId: string): boolean {
  if (line.agent === SERVER_SPEAKER || line.agent === agentId) return false;
  if (isAddressed(line)) return line.toAgents.includes(agentId);
  return isSpeech(line);
}

/** True when the entry goes in the message log file that every agent can read. */
export function onMessageLogFile(
  line: Pick<MessageLogLine, "agent" | "kind">,
): boolean {
  return line.agent === SERVER_SPEAKER || isSpeech(line);
}

/**
 * The entries of `lines` that `hearer` may hear and that were not
 * delivered to it (`delivered`), oldest first.
 */
export function undelivered(
  lines: readonly MessageLogLine[],
  delivered: ReadonlySet<number>,
  hearer: string,
): MessageLogLine[] {
  return lines.filter(
    (line) => !delivered.has(line.position) && hears(line, hearer),
  );
}

/** "A", "A and B", "A, B and C". */
export function listOf(names: readonly string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1) ?? ""}`;
}

/** An entry as an agent hears it: `<Speaker> (to <addressees>): <text>`, or `<Speaker>: <text>`. */
export function spokenLine(
  line: MessageLogLine,
  nameOf: (agentId: string) => string,
): string {
  const speaker = nameOf(line.agent);
  if (line.toEveryone) return `${speaker} (to everyone): ${line.body}`;
  if (line.toAgents.length === 0) return `${speaker}: ${line.body}`;
  return `${speaker} (to ${listOf(line.toAgents.map(nameOf))}): ${line.body}`;
}

/**
 * The line in front of what a colleague says to `hearer`:
 * `<Speaker> (to you):`, `<Speaker> (to you and the <others>):` or
 * `<Speaker> (to everyone):`.
 */
export function addressLine(
  speaker: string,
  { toAgents, toEveryone }: Pick<MessageLogLine, "toAgents" | "toEveryone">,
  hearer: string,
  nameOf: (agentId: string) => string,
): string {
  if (toEveryone) return `${speaker} (to everyone):`;
  const others = toAgents
    .filter((id) => id !== hearer)
    .map((id) => `the ${nameOf(id)}`);
  return `${speaker} (to ${listOf(["you", ...others])}):`;
}

/** How the portfolio manager hears a colleague's report. */
export function reportLine(colleague: string, body: string): string {
  return `${colleague} (finished; report to you): ${body}`;
}

/** An entry as `hearer` gets it: a private message with its address line, a report as such, speech as it was said. */
export function heardLine(
  line: MessageLogLine,
  hearer: string,
  nameOf: (agentId: string) => string,
): string {
  if (line.kind === "report") return reportLine(nameOf(line.agent), line.body);
  if (line.kind !== "private_message") return spokenLine(line, nameOf);
  return `${addressLine(nameOf(line.agent), line, hearer, nameOf)} ${line.body}`;
}

interface Heard<T> {
  messages: readonly T[];
  /** For the portfolio manager, after the private messages: who is busy. */
  busy?: T;
  speech: readonly T[];
  /** The meeting rules, placed right before the speech at index `at`. */
  rules?: { text: T; at: number };
  hands?: T;
}

/**
 * Arranges entries under their headings: `Messages for you:` with the
 * private messages and reports, then `Said at the meeting:` with the speech.
 * `hands`, when given, comes last. `heading` turns a heading text into an
 * item.
 */
export function arrangeHeard<T>(
  { messages, busy, speech, rules, hands }: Heard<T>,
  heading: (text: string) => T,
): T[] {
  const said = (lines: readonly T[]) =>
    lines.length > 0 ? [heading(UNDELIVERED_HEADING), ...lines] : [];
  return [
    ...(messages.length > 0 ? [heading(ADDRESSED_HEADING), ...messages] : []),
    ...(messages.length > 0 && busy !== undefined ? [busy] : []),
    ...(rules === undefined
      ? said(speech)
      : [
          ...said(speech.slice(0, rules.at)),
          rules.text,
          ...said(speech.slice(rules.at)),
        ]),
    ...(hands === undefined ? [] : [hands]),
  ];
}

/** `arrangeHeard` for plain texts. */
export function heardBlock(heard: Heard<string>): string[] {
  return arrangeHeard(heard, (text) => text);
}

/**
 * `lines`, the entries not yet delivered to `hearer` (from `undelivered`),
 * under their headings. Undefined when `lines` is empty.
 */
export function undeliveredBlock(
  lines: readonly MessageLogLine[],
  hearer: string,
  nameOf: (agentId: string) => string,
): string | undefined {
  if (lines.length === 0) return undefined;
  const text = (line: MessageLogLine) => heardLine(line, hearer, nameOf);
  return heardBlock({
    messages: lines.filter(isAddressed).map(text),
    speech: lines.filter((line) => !isAddressed(line)).map(text),
  }).join("\n\n");
}
