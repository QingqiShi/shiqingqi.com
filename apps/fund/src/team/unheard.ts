/** The speaker of the entries that the platform writes by itself. */
export const PLATFORM_SPEAKER = "platform";

/** How the record file names the addressees of what was said to the whole table. */
export const EVERYONE = "everyone";

/**
 * The kinds of what the seats put in the record: `said` to the whole table
 * at a meeting, a `message` to colleagues, an analyst's or the risk
 * officer's `report` to the portfolio manager (what it wrote at the end of a
 * turn of work), a seat's working `note` (what any other turn wrote at its
 * end), a hand raised (`hand`) or lowered (`hand_down`), and the start and
 * the end of a meeting of the portfolio manager (`meeting_start`,
 * `meeting_end`).
 */
export type SpokenKind =
  | "said"
  | "message"
  | "report"
  | "note"
  | "hand"
  | "hand_down"
  | "meeting_start"
  | "meeting_end";

/** What reaches only its addressees: messages and reports. */
const ADDRESSED = new Set(["message", "report"]);

/** What everyone hears: speech at the meeting, with the kinds of older records. */
const SPEECH = new Set(["said", "statement", "reply"]);

/** One entry of a meeting's record, as the runner reads it back. */
export interface RecordLine {
  position: number;
  seat: string;
  kind: string;
  /** The addressees in the order named. */
  toSeats: readonly string[];
  toEveryone: boolean;
  body: string;
}

export const MESSAGES_HEADING = "Messages for you:";
export const UNHEARD_HEADING = "Said at the meeting:";

export function isSpeech(line: Pick<RecordLine, "kind">): boolean {
  return SPEECH.has(line.kind);
}

/** True for a message or a report: an entry that reaches only its addressees. */
export function isAddressed(line: Pick<RecordLine, "kind">): boolean {
  return ADDRESSED.has(line.kind);
}

/**
 * True when `seatId` may hear the entry: a message or a report only its
 * addressees, speech everyone, and nothing else anyone. A seat never hears
 * its own entries: it said them.
 */
export function hears(
  line: Pick<RecordLine, "seat" | "kind" | "toSeats">,
  seatId: string,
): boolean {
  if (line.seat === PLATFORM_SPEAKER || line.seat === seatId) return false;
  if (isAddressed(line)) return line.toSeats.includes(seatId);
  return isSpeech(line);
}

/** True when the entry goes in the record file that every seat can read. */
export function onRecordFile(line: Pick<RecordLine, "seat" | "kind">): boolean {
  return line.seat === PLATFORM_SPEAKER || isSpeech(line);
}

/**
 * The entries of `lines` that `hearer` may hear and has not been shown
 * (`shown`), oldest first.
 */
export function unheard(
  lines: readonly RecordLine[],
  shown: ReadonlySet<number>,
  hearer: string,
): RecordLine[] {
  return lines.filter(
    (line) => !shown.has(line.position) && hears(line, hearer),
  );
}

/** "A", "A and B", "A, B and C". */
export function listOf(names: readonly string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1) ?? ""}`;
}

/** An entry as a seat hears it: `<Speaker> (to <addressees>): <text>`, or `<Speaker>: <text>`. */
export function spokenLine(
  line: RecordLine,
  nameOf: (seatId: string) => string,
): string {
  const speaker = nameOf(line.seat);
  if (line.toEveryone) return `${speaker} (to everyone): ${line.body}`;
  if (line.toSeats.length === 0) return `${speaker}: ${line.body}`;
  return `${speaker} (to ${listOf(line.toSeats.map(nameOf))}): ${line.body}`;
}

/**
 * The line in front of what a colleague says to `hearer`:
 * `<Speaker> (to you):`, `<Speaker> (to you and the <others>):` or
 * `<Speaker> (to everyone):`.
 */
export function addressLine(
  speaker: string,
  { toSeats, toEveryone }: Pick<RecordLine, "toSeats" | "toEveryone">,
  hearer: string,
  nameOf: (seatId: string) => string,
): string {
  if (toEveryone) return `${speaker} (to everyone):`;
  const others = toSeats
    .filter((id) => id !== hearer)
    .map((id) => `the ${nameOf(id)}`);
  return `${speaker} (to ${listOf(["you", ...others])}):`;
}

/** How the portfolio manager hears a colleague's report. */
export function reportLine(colleague: string, body: string): string {
  return `${colleague} (finished; report to you): ${body}`;
}

/** An entry as `hearer` gets it: a message with its address line, a report as such, speech as it was said. */
export function heardLine(
  line: RecordLine,
  hearer: string,
  nameOf: (seatId: string) => string,
): string {
  if (line.kind === "report") return reportLine(nameOf(line.seat), line.body);
  if (line.kind !== "message") return spokenLine(line, nameOf);
  return `${addressLine(nameOf(line.seat), line, hearer, nameOf)} ${line.body}`;
}

interface Heard<T> {
  messages: readonly T[];
  /** For the portfolio manager, after the messages: who is at work. */
  atWork?: T;
  speech: readonly T[];
  /** How the meeting works, right before the speech from the index `at` on. */
  rules?: { text: T; at: number };
  hands?: T;
}

/**
 * Entries under their headings: `Messages for you:` with the messages and
 * reports, then `Said at the meeting:` with the speech, which ends with
 * `hands` when it is given. `heading` makes an item of a heading.
 */
export function arrangeHeard<T>(
  { messages, atWork, speech, rules, hands }: Heard<T>,
  heading: (text: string) => T,
): T[] {
  const said = (lines: readonly T[]) =>
    lines.length > 0 ? [heading(UNHEARD_HEADING), ...lines] : [];
  return [
    ...(messages.length > 0 ? [heading(MESSAGES_HEADING), ...messages] : []),
    ...(messages.length > 0 && atWork !== undefined ? [atWork] : []),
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

/** `arrangeHeard` of texts. */
export function heardBlock(heard: Heard<string>): string[] {
  return arrangeHeard(heard, (text) => text);
}

/**
 * The entries `hearer` has not heard (from `unheard`), under their
 * headings; undefined when there are none.
 */
export function unheardBlock(
  lines: readonly RecordLine[],
  hearer: string,
  nameOf: (seatId: string) => string,
): string | undefined {
  if (lines.length === 0) return undefined;
  const text = (line: RecordLine) => heardLine(line, hearer, nameOf);
  return heardBlock({
    messages: lines.filter(isAddressed).map(text),
    speech: lines.filter((line) => !isAddressed(line)).map(text),
  }).join("\n\n");
}
