/** The speaker of the entries that the platform writes by itself. */
export const PLATFORM_SPEAKER = "platform";

/** How the record file names the addressees of what was said to the whole table. */
export const EVERYONE = "everyone";

/**
 * The kinds of what the seats put in the record: `said` to the whole table
 * at a meeting, a `message` to colleagues, an analyst's `report` to the
 * portfolio manager (what it wrote at the end of a turn of work), a seat's
 * working `note` (what any other turn wrote at its end), and a hand raised
 * (`hand`) or lowered (`hand_down`).
 */
export type SpokenKind =
  "said" | "message" | "report" | "note" | "hand" | "hand_down";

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

/** How the portfolio manager hears an analyst's report. */
export function reportLine(analyst: string, body: string): string {
  return `${analyst} (finished; report to you): ${body}`;
}

/** An entry as `hearer` gets it: a message with its address line, a report as such, speech as it was said. */
function heardLine(
  line: RecordLine,
  hearer: string,
  nameOf: (seatId: string) => string,
): string {
  if (line.kind === "report") return reportLine(nameOf(line.seat), line.body);
  if (line.kind !== "message") return spokenLine(line, nameOf);
  return `${addressLine(nameOf(line.seat), line, hearer, nameOf)} ${line.body}`;
}

/** An entry as `hearer` is shown it, with its position. */
export interface HeardPart {
  text: string;
  position?: number;
}

export function heardPart(
  line: RecordLine,
  hearer: string,
  nameOf: (seatId: string) => string,
): HeardPart & { position: number } {
  return { text: heardLine(line, hearer, nameOf), position: line.position };
}

/**
 * Entries under their headings: `Messages for you:` with the messages and
 * reports, then `Said at the meeting:` with the speech, which ends with
 * `hands` when it is given.
 */
export function heardBlock({
  messages,
  atWork,
  speech,
  hands,
}: {
  messages: readonly string[];
  /** For the portfolio manager, after the messages: who is at work. */
  atWork?: string;
  speech: readonly string[];
  hands?: string;
}): string[] {
  return [
    ...(messages.length > 0 ? [MESSAGES_HEADING, ...messages] : []),
    ...(messages.length > 0 && atWork !== undefined ? [atWork] : []),
    ...(speech.length > 0 ? [UNHEARD_HEADING, ...speech] : []),
    ...(hands === undefined ? [] : [hands]),
  ];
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

/**
 * The longest `speak` answer, in UTF-8 bytes. It holds whole entries only,
 * so it may be longer than other tool answers, but stays well under the
 * agent process's limit of about 25,000 tokens for one answer.
 */
export const MAX_SPOKEN_BYTES = 60_000;

/**
 * The parts that fit in `limit` bytes when joined by blank lines. Notes
 * always come; entries come whole and oldest first, and after the first
 * entry that does not fit, no later entry comes. An entry larger than the
 * whole limit comes cut when it is the first entry, so that it cannot hold
 * back the rest for good.
 */
export function fitParts(
  parts: readonly HeardPart[],
  limit: number,
): { shown: HeardPart[]; left: number[] } {
  const shown: HeardPart[] = [];
  const left: number[] = [];
  let bytes = 0;
  for (const part of parts) {
    const size = Buffer.byteLength(part.text) + 2;
    if (part.position === undefined) {
      shown.push(part);
      bytes += size;
    } else if (left.length === 0 && bytes + size <= limit) {
      shown.push(part);
      bytes += size;
    } else if (
      left.length === 0 &&
      size > limit &&
      shown.every((earlier) => earlier.position === undefined)
    ) {
      shown.push({ ...part, text: cutTo(part.text, limit - bytes) });
      bytes = limit;
    } else {
      left.push(part.position);
    }
  }
  return { shown, left };
}

function cutTo(text: string, limit: number): string {
  const total = Buffer.byteLength(text);
  const note = `\n\n[This entry has ${String(total)} bytes; only the first part is shown. The whole entry is in the record of the meeting.]`;
  let bytes = Buffer.byteLength(note) + 2;
  let shown = "";
  for (const char of text) {
    bytes += Buffer.byteLength(char);
    if (bytes > limit) break;
    shown += char;
  }
  return `${shown}${note}`;
}

/** The note at the end of a `speak` answer that left out the entries at `left`. */
export function notFittedNote(left: readonly number[], record: string): string {
  const first = left[0] ?? 0;
  const last = left.at(-1) ?? first;
  if (left.length === 1) {
    return `1 more reply did not fit here. It is in the record of the meeting, ${record}, entry ${String(first)}, and it will also come with what you hear next.`;
  }
  return `${String(left.length)} more replies did not fit here. They are in the record of the meeting, ${record}, entries ${String(first)} to ${String(last)}, and they will also come with what you hear next.`;
}
