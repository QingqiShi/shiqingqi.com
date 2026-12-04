import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { EMPTY_BODY } from "#src/fund/record/empty-body.ts";
import type { PlatformClient } from "../platform-client.ts";
import { meetingRecord } from "../records.ts";
import { longDate, playbookLine } from "../run-meeting.ts";
import type { TeamFolders } from "../team-folders.ts";
import {
  EVERYONE,
  hears,
  isSpeech,
  onRecordFile,
  PLATFORM_SPEAKER,
} from "../unheard.ts";
import { pm } from "./canned-team.ts";
import { count, markerOf, type Checks } from "./checks.ts";

export const ordersSchema = z.object({
  orders: z.array(
    z.object({ id: z.string(), signedBy: z.string().nullable() }),
  ),
});
export const filesSchema = z.object({
  files: z.array(z.object({ path: z.string(), content: z.string() })),
});
export const recordSchema = z.object({
  meeting: z.object({
    id: z.string(),
    key: z.string(),
    date: z.string(),
    status: z.string(),
    minutes: z.string().nullable(),
  }),
  entries: z.array(
    z.object({
      position: z.number(),
      seat: z.string(),
      kind: z.string(),
      toSeats: z.array(z.string()),
      toEveryone: z.boolean(),
      body: z.string(),
    }),
  ),
});

/** What one canned turn got: its message and every tool answer, and what it wrote at the end. */
export interface Received {
  seat: string;
  prompt: string;
  answers: string[];
  /** When each answer came back, by the harness's clock. */
  answeredAt: number[];
  /** When the session started and ended, by the harness's clock. */
  start: number;
  end?: number;
  /** What the turn wrote at its end. */
  wrote?: string;
  /** The turn threw, so the seat is shown its message again. */
  failed?: boolean;
  /** The turn only heard speech, as the program counted it. */
  hearing?: boolean;
  /** The description of its send_message, which lists its colleagues. */
  colleagues?: string;
}

/**
 * True when `prompt` opens a seat's first message of a run on `date`: the
 * date and time in New York, then the playbook line of the team's folder
 * `files`.
 */
export function opensRun(prompt: string, date: string, files: string): boolean {
  const [first = "", second] = prompt.split("\n\n");
  return (
    first.startsWith(`${longDate(date)}, `) && second === playbookLine(files)
  );
}

/** How a seat is shown the entry with the marker `mark`. */
function shownAs(mark: string): string {
  return mark === EMPTY_BODY.report ? mark : `[${mark}]`;
}

/** True when the two turns ran at the same time for a while. */
export function overlap(a: Received, b: Received): boolean {
  return (
    Math.max(a.start, b.start) < Math.min(a.end ?? Infinity, b.end ?? Infinity)
  );
}

export function turnsOf(
  turns: readonly Received[],
  seatId: string,
): Received[] {
  return turns.filter((turn) => turn.seat === seatId);
}

/** The turn's message and every tool answer. */
export function textOf(turn: Received): string {
  return [turn.prompt, ...turn.answers].join("\n");
}

/** What the record must hold, in order: speaker, kind, addressees, marker. */
export type Expected = [
  string,
  string,
  readonly string[] | typeof EVERYONE,
  string,
];

const toLine = ([seat, kind, to]: Expected) => ({
  seat,
  kind,
  toSeats: to === EVERYONE ? [] : to,
});

/** Each seat's entries in the order it made them. */
function bySeat(entries: readonly Expected[]): Map<string, string[]> {
  const seats = new Map<string, string[]>();
  for (const entry of entries) {
    const own = seats.get(entry[0]) ?? [];
    own.push(JSON.stringify(entry));
    seats.set(entry[0], own);
  }
  return seats;
}

/**
 * Checks the record of a canned day on the platform and in `records/`:
 * every entry, each seat's in its order (seats work at the same time, so
 * there is no one order of the whole day); in the record file only the
 * minutes and what was said at the meetings, and no message, note or
 * raised hand; and that
 * neither what the canned seats got nor any file in `records/` names a
 * trader.
 */
export async function checkRecord({
  platform,
  folders,
  date,
  pmId,
  nameOf,
  expected,
  received,
  checks,
}: {
  platform: PlatformClient;
  folders: TeamFolders;
  date: string;
  pmId: string;
  nameOf: (seatId: string) => string;
  expected: readonly Expected[];
  received: readonly Received[];
  checks: Checks;
}): Promise<void> {
  const seen = received
    .flatMap((turn) => [turn.prompt, ...turn.answers])
    .join("\n");
  const record = recordSchema.parse(
    await platform.must("read_record", {}, pmId),
  );
  const spoken = record.entries.filter(
    (entry) => entry.seat !== PLATFORM_SPEAKER,
  );
  // The minutes head the record file.
  const minutesMark =
    record.meeting.minutes === null
      ? undefined
      : markerOf(record.meeting.minutes);
  const asStored = spoken.map((entry): Expected => [
    entry.seat,
    entry.kind,
    entry.toEveryone ? EVERYONE : entry.toSeats,
    markerOf(entry.body) ?? entry.body,
  ]);
  const stored = bySeat(asStored);
  const wanted = bySeat(expected);
  const wrongSeats = [...new Set([...stored.keys(), ...wanted.keys()])].filter(
    (seat) =>
      JSON.stringify(stored.get(seat) ?? []) !==
      JSON.stringify(wanted.get(seat) ?? []),
  );
  checks.check(
    "R. the platform's record holds every entry, each seat's in its order, with its kind and addressees",
    wrongSeats.length === 0,
    wrongSeats
      .map(
        (seat) =>
          `${seat}: ${(stored.get(seat) ?? []).join(" ")} | wanted ${(wanted.get(seat) ?? []).join(" ")}`,
      )
      .join("; "),
  );

  const file = readFileSync(
    path.join(folders.records, "meetings", `${date}.md`),
    "utf8",
  );
  // The file numbers its own entries: the platform's and the speech.
  const headings = record.entries
    .filter(onRecordFile)
    .flatMap((entry, index) =>
      isSpeech(entry)
        ? [`## ${String(index + 1)}. ${nameOf(entry.seat)} → ${EVERYONE}`]
        : [],
    );
  const fileLines = file.split("\n");
  const wholeLines = meetingRecord(record, nameOf).split("\n");
  const differsAt = wholeLines.findIndex((line, i) => fileLines[i] !== line);
  checks.check(
    "R. the record file, which the host wrote from the entries it read one write at a time, is what a whole read of the record gives",
    differsAt === -1 && fileLines.length === wholeLines.length,
    differsAt === -1
      ? ""
      : `line ${String(differsAt + 1)}: ${fileLines[differsAt] ?? "(none)"} | wanted ${wholeLines[differsAt]}`,
  );
  const places = headings.map((heading) => file.indexOf(`${heading}\n`));
  checks.check(
    "R. the record file holds what was said at the meeting, in order",
    places.every((at, i) => at >= 0 && (i === 0 || at > (places[i - 1] ?? 0))),
    headings.filter((_, i) => (places[i] ?? -1) < 0).join(" | "),
  );
  const leaked = expected
    .filter(([, kind]) =>
      [
        "message",
        "report",
        "note",
        "hand",
        "hand_down",
        "meeting_start",
        "meeting_end",
      ].includes(kind),
    )
    .map(([, , , mark]) => mark)
    .filter((mark) => mark !== minutesMark && file.includes(`[${mark}]`));
  const numbered = file.match(/^## \d+\. /gm)?.length ?? 0;
  const onFile = record.entries.filter(onRecordFile).length;
  checks.check(
    "P. the record file that every seat reads holds no message, report, note or raised hand",
    leaked.length === 0 && numbered === onFile,
    `${leaked.join(" ")} ${String(numbered)} numbered headings for ${String(onFile)} entries`,
  );

  const recordsText = readdirSync(folders.records, { recursive: true })
    .map((relative) => path.join(folders.records, String(relative)))
    .filter((full) => statSync(full).isFile())
    .map((full) => readFileSync(full, "utf8"))
    .join("\n");
  checks.check(
    "D. no text a canned seat got names a trader",
    !/trader/i.test(seen),
  );
  checks.check(
    "D. no file in records/ names a trader",
    !/trader/i.test(recordsText),
  );
}

/**
 * Checks one run's turns: a seat hears an entry of the others only when
 * the rule lets it, and then at most once; what an analyst or the risk
 * officer wrote at the end of a turn of work is its report, which reaches
 * the chair and no one else, and what any other turn wrote at its end (the
 * chair's, one whose only doing was at the meeting, one that ended while a
 * meeting was on) reaches no one; and, with `complete`, every seat that
 * worked in the run hears every entry it may hear.
 */
export function checkHearing({
  received,
  expected,
  checks,
  label,
  complete = false,
}: {
  received: readonly Received[];
  expected: readonly Expected[];
  checks: Checks;
  label: string;
  complete?: boolean;
}): void {
  const textOf = (seat: string) =>
    received
      .filter((turn) => turn.seat === seat && turn.failed !== true)
      .flatMap((turn) => [turn.prompt, ...turn.answers])
      .join("\n");
  const seats = [...new Set(received.map((turn) => turn.seat))];
  const wrong = seats.flatMap((seat) => {
    const text = textOf(seat);
    return expected
      .filter(([by]) => by !== seat)
      .flatMap((entry) => {
        const n = count(text, shownAs(entry[3]));
        const may = hears(toLine(entry), seat);
        const bad = (may ? n > 1 : n > 0) || (complete && may && n === 0);
        return bad ? [`${seat} ${entry[3]}×${String(n)}`] : [];
      });
  });
  checks.check(
    `${label}: each seat hears only what it may, and at most once${complete ? "; every seat hears all it may" : ""}`,
    wrong.length === 0,
    wrong.join(" "),
  );

  const kindOf = new Map(expected.map(([, kind, , mark]) => [mark, kind]));
  const strayed = received.flatMap((turn) => {
    const mark = turn.wrote === undefined ? undefined : markerOf(turn.wrote);
    if (mark === undefined || turn.failed === true) return [];
    const report = kindOf.get(mark) === "report";
    const reaches = report ? [pm.id] : [];
    return [
      ...(report && turn.seat === pm.id
        ? [`${mark} of ${turn.seat} is a report`]
        : []),
      ...seats
        .filter((other) => other !== turn.seat && !reaches.includes(other))
        .filter((other) => textOf(other).includes(`[${mark}]`))
        .map((other) => `${mark} reached ${other}`),
      ...(complete && report && !textOf(pm.id).includes(`[${mark}]`)
        ? [`${mark} did not reach ${pm.id}`]
        : []),
    ];
  });
  checks.check(
    `${label}: what an analyst or the risk officer writes at the end of a turn of work reaches the chair and no one else; what the chair, or anyone at a meeting, writes at the end of a turn reaches no one`,
    strayed.length === 0,
    strayed.join(" "),
  );
}

/** The entries that a canned day expects on the record. */
export const said = (seat: string, mark: string): Expected => [
  seat,
  "said",
  EVERYONE,
  mark,
];
export const note = (seat: string, mark = "(no note)"): Expected => [
  seat,
  "note",
  [],
  mark,
];
/** What a seat other than the chair wrote at the end of a turn of work: its report to the chair. */
export const report = (seat: string, mark: string): Expected => [
  seat,
  "report",
  [pm.id],
  mark,
];
export const message = (seat: string, to: string, mark: string): Expected => [
  seat,
  "message",
  [to],
  mark,
];
export const hand = (seat: string): Expected => [
  seat,
  "hand",
  [],
  "Raised a hand.",
];
export const handDown = (seat: string): Expected => [
  seat,
  "hand_down",
  [],
  "Lowered a hand.",
];
/** The chair's first speech began a meeting. */
export const meetingStart = (seat: string): Expected => [
  seat,
  "meeting_start",
  [],
  EMPTY_BODY.meeting_start,
];
/** A meeting ended. */
export const meetingEnd = (seat: string): Expected => [
  seat,
  "meeting_end",
  [],
  EMPTY_BODY.meeting_end,
];
export const idleNotes = (...seats: string[]) =>
  seats.map((seat) => note(seat));
/** The chair hired the analyst; the brief is the entry's body. */
export const hired = (
  seat: string,
  analyst: string,
  mark: string,
): Expected => [seat, "hired", [analyst], mark];
/** The chair let the analyst go; the reason is the entry's body. */
export const dismissed = (
  seat: string,
  analyst: string,
  mark: string,
): Expected => [seat, "dismissed", [analyst], mark];
