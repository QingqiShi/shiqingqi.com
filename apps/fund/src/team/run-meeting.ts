import { z } from "zod";
import {
  PLAYBOOK_PATH,
  privateOwner,
} from "#src/fund/files/check-file-path.ts";
import { addSessions } from "#src/fund/market/add-sessions.ts";
import { isSession } from "#src/fund/market/is-session.ts";
import { cutOffMeeting, cutOffStarts } from "./cut-off-meeting.ts";
import {
  finishDay,
  PmDownError,
  pmDownNote,
  writtenMinutes,
} from "./finish-day.ts";
import {
  ownPrefix,
  type KeptFolders,
  type PlatformFile,
} from "./kept-folders.ts";
import type { OperationsLog } from "./operations-log.ts";
import type { PlatformClient } from "./platform-client.ts";
import type { Records } from "./records.ts";
import { earlierToday, resumeLine, seatResumeLine } from "./resume-line.ts";
import type { Roster, TeamSeat } from "./roster.ts";
import { makeSeatFolders, type TeamFolders } from "./team-folders.ts";
import { timelineLines } from "./timeline.ts";
import type { RecordLine } from "./unheard.ts";
import type { UsageReport } from "./usage-report.ts";

export {
  signOffRequest,
  signOffResult,
  unsignedLine,
} from "./sign-off-request.ts";
export { finishDay, PmDownError, wrapUpLine } from "./finish-day.ts";
export {
  EARLIER_HEADING,
  RESUME_LINE,
  resumeLine,
  seatResumeLine,
} from "./resume-line.ts";

/** What the day needs of the seats (`Team`). */
export interface SeatRunner {
  /** Reads today's record and what each seat was shown, after the open. */
  open: () => Promise<void>;
  /** True when the seat's first turn of the day ended well, in this run or an earlier one. */
  started: (seatId: string) => boolean;
  /** Today's record, as this run knows it. */
  record: () => readonly RecordLine[];
  /**
   * Leaves a seat the note for its first turn of the run: `first` before
   * everything else, `beforeMessage` just before the lines of the program.
   */
  noteFor: (seatId: string, first?: string, beforeMessage?: string) => void;
  /** Runs `hook` before each turn of the seat starts. */
  beforeTurn: (seatId: string, hook: () => Promise<void>) => void;
  /** The start of the seat's day, with `message` as the line of its first turn. */
  begin: (seatId: string, message?: string) => void;
  /** How an analyst hired during the day starts it. */
  onHire: (start: (seat: TeamSeat) => void) => void;
  /** A line of the day that starts the seat's next turn. */
  give: (seatId: string, message: string) => void;
  /** Waits until every seat is idle and nothing waits that starts a turn. */
  settle: () => Promise<void>;
  /** Stops every session and waits for the turns to end. */
  stop: (error: Error) => Promise<void>;
  /** Marks the end of the day in the timeline and saves what each seat was shown. */
  closed: (ended: "closed" | "interrupted") => Promise<void>;
  /** The seats whose turn failed in every attempt and that have not worked since. */
  unsolved: () => readonly { seatId: string; reason: string }[];
  readonly turnsStarted: number;
  readonly hearingTurns: number;
}

export interface MeetingDeps {
  seats: SeatRunner;
  platform: PlatformClient;
  folders: TeamFolders;
  files: KeptFolders;
  records: Records;
  /** The team: the open loads it, and a hire or a dismissal changes it. */
  roster: Roster;
  usage: UsageReport;
  /** What this run did, for `records/operations/<date>.json`. */
  operations: OperationsLog;
  log: (line: string) => void;
}

const errorSchema = z.object({ error: z.object({ code: z.string() }) });
const filesSchema = z.object({
  files: z.array(
    z.object({
      path: z.string(),
      content: z.string(),
      version: z.number().optional(),
      staleSha256s: z.array(z.string()).optional(),
    }),
  ),
});
const orderRef = z.object({
  id: z.string(),
  symbol: z.string(),
  side: z.string(),
});
const openedSchema = z.object({
  meeting: z.object({ id: z.string(), date: z.string() }),
  resumed: z.boolean(),
  deposit: z
    .object({
      amountUsd: z.number(),
      gbpAmount: z.number().nullable(),
      gbpUsd: z.number().nullable(),
    })
    .nullable(),
  abandoned: z.array(z.object({ date: z.string() })),
  unrecordedOrders: z.array(orderRef.extend({ through: z.string() })),
  expiredOrders: z.array(orderRef),
  waitingOrders: z
    .array(
      orderRef.extend({
        quantity: z.number(),
        limitPrice: z.number(),
        proposedOn: z.string(),
      }),
    )
    .default([]),
  reminders: z.record(
    z.string(),
    z.array(
      z.object({
        dueOn: z.string(),
        body: z.string(),
        createdBy: z.string(),
      }),
    ),
  ),
  waitingSplits: z.array(
    z.object({
      symbol: z.string(),
      date: z.string(),
      numerator: z.number(),
      denominator: z.number(),
      sharesBefore: z.number(),
      sharesAfter: z.number(),
    }),
  ),
  fetchFailures: z.array(z.object({ symbol: z.string() })),
  buysOutsideUniverse: z.array(
    z.object({
      id: z.string(),
      symbol: z.string(),
      quantity: z.number(),
      limitPrice: z.number(),
      validUntil: z.string(),
    }),
  ),
  restoredFiles: z
    .array(z.object({ path: z.string(), seat: z.string().nullable() }))
    .default([]),
  team: z.array(
    z.object({
      id: z.string(),
      role: z.string(),
      name: z.string(),
      brief: z.string(),
    }),
  ),
  formerAnalysts: z.array(z.object({ id: z.string(), name: z.string() })),
});
export type Opened = z.infer<typeof openedSchema>;

/**
 * Opens the meeting of `date` (or resumes it), sets the meeting on the
 * client, and loads the team that the platform gives back into the roster.
 */
export async function openMeeting(
  deps: Pick<MeetingDeps, "platform" | "roster" | "log">,
  date: string,
): Promise<z.infer<typeof openedSchema>> {
  const { platform, roster, log } = deps;
  const pm = roster.chair();
  platform.meetingDate = date;
  // The platform keeps each seat's name to show it on the site, so it gets
  // the display name, not the name the seats see.
  const open = () =>
    platform.call("open_meeting", { date, roster: roster.forOpen() }, pm.id);
  let opened = await open();
  const refusal = errorSchema.safeParse(opened.body);
  if (!opened.ok && refusal.data?.error.code === "no_fx_rate") {
    log("The exchange rate is not stored yet: refreshing the book's prices.");
    await platform.must("refresh_data", {}, pm.id);
    opened = await open();
  }
  if (!opened.ok) {
    throw new Error(
      `open_meeting failed with ${String(opened.status)}: ${JSON.stringify(opened.body).slice(0, 500)}`,
    );
  }
  const result = openedSchema.parse(opened.body);
  platform.meetingId = result.meeting.id;
  roster.load(result.team, result.formerAnalysts);
  log(
    `${result.resumed ? "Resumed" : "Opened"} the meeting of ${date} (${result.meeting.id}).`,
  );
  return result;
}

/**
 * Makes the folders ready for the seats after the open: makes the folders
 * of each seat on the team, writes into `files/` and into each seat's own
 * folder each of the platform's files that is not there, and each that the
 * owner set back (`KeptFolders.open`); starts the sync of versions from the
 * platform's files, and writes `records/` again. Gives the platform's files.
 */
export async function prepareFolders(
  deps: Pick<
    MeetingDeps,
    "platform" | "folders" | "files" | "records" | "roster" | "log"
  >,
): Promise<PlatformFile[]> {
  const { platform, folders, files, records, roster, log } = deps;
  const pm = roster.chair();
  for (const seat of roster.seats) {
    makeSeatFolders(folders, seat.id);
    files.join(seat);
  }
  const restored = await files.open(
    async () =>
      filesSchema.parse(await platform.must("read_all_files", {}, pm.id)).files,
  );
  const platformFiles = restored.files;
  const meetings = await records.rebuild();
  log(
    `${String(platformFiles.length)} file(s) on the platform; written back: ${String(restored.team)} to files/, ${String(restored.own)} to the seats' own folders; records/: ${String(meetings)} meeting(s).`,
  );
  return platformFiles;
}

function json(value: unknown): string {
  return JSON.stringify(value, null, 1);
}

/** `Wednesday, 25 November 2026`. */
export function longDate(date: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${date}T00:00:00Z`));
}

/** The date as the first line of a seat's day, and on a day with no session that the market is closed and when it trades next. */
export function dateLine(date: string): string {
  return isSession(date)
    ? longDate(date)
    : `${longDate(date)}\nThe market is closed today. The next trading day is ${longDate(addSessions(date, 1))}.`;
}

/** What every seat is told of the playbook in its first message of the day; `files` is the team's folder. */
export function playbookLine(files: string): string {
  return `The fund's playbook is at ${files}/playbook.md. Read it before you start today.`;
}

/** The parts that are given, one blank line apart; undefined when none is. */
function paragraphs(...parts: (string | undefined)[]): string | undefined {
  const given = parts.filter((part) => part !== undefined);
  return given.length > 0 ? given.join("\n\n") : undefined;
}

type Reminders = Opened["reminders"][string];

function reminderLines(
  reminders: Reminders,
  seat: TeamSeat,
  roster: Roster,
): string {
  return reminders
    .map((reminder) => {
      const setBy =
        reminder.createdBy === seat.id
          ? "you"
          : `the ${roster.nameOf(reminder.createdBy)}`;
      return `- ${reminder.body} (set by ${setBy}, due ${reminder.dueOn})`;
    })
    .join("\n");
}

/**
 * What a seat is told of a file that was set back to an earlier version on
 * the site: for a file of the team's folder its path there, for a file of
 * the seat's own folder its path in that folder.
 */
export function setBackLine(path: string): string {
  const own = privateOwner(path);
  return own === undefined
    ? `${path} has been set back to an earlier version.`
    : `${path.slice(ownPrefix(own).length)} in your private folder has been set back to an earlier version.`;
}

/**
 * The files set back that a seat is told of: its own, and those of the
 * team's folder whose version it wrote; the chair, all of the team's folder.
 */
function setBackLines(opened: Opened, seat: TeamSeat): string[] {
  return opened.restoredFiles
    .filter(({ path, seat: writer }) =>
      privateOwner(path) === undefined
        ? seat.role === "pm" || writer === seat.id
        : privateOwner(path) === seat.id,
    )
    .map(({ path }) => setBackLine(path));
}

/** The note of a seat other than the chair for its first turn of the day: the date, the playbook line when the fund has a playbook, its files that were set back, then its reminders. */
function seatNote(
  opened: Opened,
  playbook: string | undefined,
  seat: TeamSeat,
  roster: Roster,
): string {
  const reminders = opened.reminders[seat.id] ?? [];
  return [
    dateLine(opened.meeting.date),
    ...(playbook === undefined ? [] : [playbook]),
    ...setBackLines(opened, seat),
    ...(reminders.length > 0
      ? [`Your reminders due:\n${reminderLines(reminders, seat, roster)}`]
      : []),
  ].join("\n\n");
}

function usd(amount: number): string {
  return amount.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/** What happened to the book, the orders and the S&P 500 list since the last meeting, one line each. */
export function notesForToday(opened: Opened, roster: Roster): string[] {
  const notes: string[] = [];
  const { deposit } = opened;
  if (deposit) {
    const gbp =
      deposit.gbpAmount !== null && deposit.gbpUsd !== null
        ? ` (GBP ${usd(deposit.gbpAmount)} at ${deposit.gbpUsd.toFixed(4)})`
        : "";
    notes.push(
      `The fund's starting capital was booked today: USD ${usd(deposit.amountUsd)}${gbp}.`,
    );
  }
  for (const old of opened.abandoned) {
    notes.push(`Work on ${old.date} was never finished.`);
  }
  for (const order of opened.unrecordedOrders) {
    notes.push(
      `The ${order.symbol} ${order.side} order (${order.id}) has not filled as of ${order.through}.`,
    );
  }
  for (const order of opened.expiredOrders) {
    notes.push(
      `The ${order.symbol} ${order.side} order (${order.id}) has expired.`,
    );
  }
  for (const order of opened.waitingOrders) {
    notes.push(
      `The ${order.symbol} ${order.side} order for ${String(order.quantity)} ${order.quantity === 1 ? "share" : "shares"} at USD ${order.limitPrice.toFixed(2)} (${order.id}), proposed on ${order.proposedOn}, still waits for the risk officer's sign-off.`,
    );
  }
  for (const split of opened.waitingSplits) {
    notes.push(
      `${split.symbol} split ${String(split.numerator)}-for-${String(split.denominator)} on ${split.date} (${String(split.sharesBefore)} shares become ${String(split.sharesAfter)}); it has not been applied to the holdings yet.`,
    );
  }
  if (opened.fetchFailures.length > 0) {
    notes.push(
      `Prices could not be updated for ${opened.fetchFailures.map((failure) => failure.symbol).join(", ")} and may be stale.`,
    );
  }
  for (const order of opened.buysOutsideUniverse) {
    notes.push(
      `${order.symbol} has left the S&P 500. The buy order for ${String(order.quantity)} ${order.quantity === 1 ? "share" : "shares"} at USD ${order.limitPrice.toFixed(2)} (${order.id}, good until ${order.validUntil}) is still working.`,
    );
  }
  notes.push(...setBackLines(opened, roster.chair()));
  for (const seat of roster.seats) {
    for (const reminder of opened.reminders[seat.id] ?? []) {
      const who = seat.role === "pm" ? "You have" : `The ${seat.name} has`;
      notes.push(`${who} a reminder due (${reminder.dueOn}): ${reminder.body}`);
    }
  }
  return notes;
}

function notesBlock(notes: readonly string[]): string | undefined {
  return notes.length > 0
    ? `Notes for today:\n\n${notes.map((note) => `- ${note}`).join("\n")}`
    : undefined;
}

/**
 * The portfolio manager's message that starts the day: the date, the
 * playbook line when the fund has a playbook, and the notes for today
 * (what happened since the last day and every seat's reminders).
 */
export function openingMessage(
  opened: Opened,
  roster: Roster,
  playbook: string | undefined,
): string {
  return [
    dateLine(opened.meeting.date),
    playbook,
    notesBlock(notesForToday(opened, roster)),
  ]
    .filter((part) => part !== undefined)
    .join("\n\n");
}

/**
 * Runs the day of `date` in one process. First the open, which gives the
 * team; every seat's first message of the day tells it to read the
 * playbook, when the fund has one. Then every seat on the team starts its
 * day at the same time, the portfolio manager with the opening message,
 * and an analyst hired during the day starts its day at once, with the
 * same note as a colleague at the open. After that the program only
 * reacts: a message or speech starts the turn of an idle colleague, an
 * order goes to the risk officer and the decision to the portfolio
 * manager, until the close (`finishDay`). At the close, and when it interrupts the day on a
 * failure of the program, it adds this run to the operations log. A later
 * run on the same date resumes the day: what a seat was not shown is
 * shown, a seat whose first turn was cut off starts its day again, told
 * what it wrote before, and no work is repeated.
 */
export async function runMeeting(
  deps: MeetingDeps,
  date: string,
): Promise<void> {
  const { seats, folders, roster, operations, log } = deps;
  const pm = roster.chair();
  const atOpen = await openMeeting(deps, date);
  try {
    const playbookText = (await prepareFolders(deps)).find(
      (file) => file.path === PLAYBOOK_PATH,
    )?.content;
    // A seat is told only of a file that its folder now has as set back.
    const opened = {
      ...atOpen,
      restoredFiles: atOpen.restoredFiles.filter(({ path }) =>
        deps.files.holds(path),
      ),
    };
    const playbook =
      playbookText === undefined || playbookText.trim() === ""
        ? undefined
        : playbookLine(folders.files);
    // Read before `seats.open()`, which starts this run's part of the timeline.
    const timeline = timelineLines(folders, date);
    const cutOff = cutOffMeeting(timeline, opened.meeting.id);
    const startAgain = cutOffStarts(timeline, opened.meeting.id);
    await seats.open();
    seats.onHire((seat) => {
      seats.noteFor(seat.id, seatNote(opened, playbook, seat, roster));
      seats.begin(seat.id);
    });
    for (const seat of roster.seats) {
      if (seat.id === pm.id) continue;
      seats.noteFor(
        seat.id,
        seatNote(opened, playbook, seat, roster),
        seats.started(seat.id)
          ? paragraphs(
              seatResumeLine(cutOff),
              earlierToday(seats.record(), seat, roster),
            )
          : undefined,
      );
    }
    let minutesBeforePmTurn: string | undefined;
    seats.beforeTurn(pm.id, async () => {
      minutesBeforePmTurn = await writtenMinutes(folders, date);
    });

    if (seats.started(pm.id)) {
      seats.noteFor(
        pm.id,
        paragraphs(
          dateLine(date),
          playbook,
          notesBlock(notesForToday(opened, roster)),
        ),
        paragraphs(
          resumeLine(cutOff, roster),
          earlierToday(seats.record(), pm, roster),
        ),
      );
      if (startAgain.has(pm.id)) seats.begin(pm.id);
    } else {
      seats.begin(pm.id, openingMessage(opened, roster, playbook));
    }
    for (const seat of roster.seats) {
      if (seat.id === pm.id) continue;
      if (!seats.started(seat.id) || startAgain.has(seat.id)) {
        seats.begin(seat.id);
      }
    }

    const closed = await finishDay(deps, date, () => minutesBeforePmTurn);
    await seats.closed("closed");
    const run = operations.finish("closed");
    if (run) await deps.records.addOperationsRun(date, run);
    await deps.records.meetingEnded();
    log(
      `Closed. Live orders: ${String(closed.live.length)}, waiting for a sign-off: ${String(closed.waiting.length)}, vetoed: ${String(closed.vetoed.length)}, cancelled: ${String(closed.cancelled.length)}.`,
    );
    for (const order of closed.live) log(`  live: ${json(order)}`);
  } catch (error) {
    deps.platform.stopWaiting();
    await seats.stop(error instanceof Error ? error : new Error(String(error)));
    await seats.closed("interrupted");
    await interruptMeeting(deps, pm.id, error);
    throw error;
  }
}

/**
 * Marks the meeting as interrupted, with a note that says why, adds the
 * run to the operations log when `operations` is given, and writes the
 * records again, as far as the platform answers.
 */
export async function interruptMeeting(
  deps: Pick<MeetingDeps, "platform" | "records" | "log"> &
    Partial<Pick<MeetingDeps, "operations">>,
  pmId: string,
  error: unknown,
): Promise<void> {
  const { platform, records, operations, log } = deps;
  if (platform.meetingId === undefined) return;
  // The run ends: a wait for the platform would keep it from ending.
  platform.stopWaiting();
  const name = error instanceof Error ? error.name : "Error";
  try {
    const interrupted = await platform.call(
      "interrupt_meeting",
      {
        note:
          error instanceof PmDownError
            ? pmDownNote(error.reason)
            : `Today's work was interrupted (${name}).`,
      },
      pmId,
    );
    if (interrupted.ok) {
      log("Interrupted the meeting. Run the meeting again to resume it.");
    }
  } catch {
    // The platform may be what failed; the meeting then stays open and a
    // later run resumes it the same way.
  }
  const run = operations?.finish("interrupted");
  if (operations && run) await records.addOperationsRun(operations.date, run);
  await records.meetingEnded();
}
