import { z } from "zod";
import {
  PLAYBOOK_PATH,
  privateOwner,
} from "#src/fund/files/check-file-path.ts";
import { type ReportLanguage, sayIn } from "#src/fund/journal/say-in.ts";
import { addSessions } from "#src/fund/market/add-sessions.ts";
import { exchangeDate } from "#src/fund/market/exchange-date.ts";
import { isSession } from "#src/fund/market/is-session.ts";
import { cutOffMeeting } from "./cut-off-meeting.ts";
import { finishDay, PmDownError, pmDownNote } from "./finish-day.ts";
import {
  ownPrefix,
  type KeptFolders,
  type PlatformFile,
} from "./kept-folders.ts";
import type { OperationsLog } from "./operations-log.ts";
import type { PlatformClient } from "./platform-client.ts";
import type { Records } from "./records.ts";
import {
  earlierToday,
  resumeLine,
  seatResumeLine,
  earlierWork,
} from "./resume-line.ts";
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

/** What a session needs of the seats (`Team`). */
export interface SeatRunner {
  /** Reads the session's record and what each seat was shown, after the start. */
  open: () => Promise<void>;
  /** True when the seat's first turn of the session ended well, in this run or an earlier one. */
  started: (seatId: string) => boolean;
  /** The session's record, as this run knows it. */
  record: () => readonly RecordLine[];
  /** The record positions the seat was shown in the session, in this run or an earlier one. */
  shownBefore: (seatId: string) => ReadonlySet<number>;
  /** Leaves a seat the note that comes first in its first turn of the run. */
  noteFor: (seatId: string, first: string) => void;
  /** Runs `hook` before each turn of the seat starts. */
  beforeTurn: (seatId: string, hook: () => Promise<void>) => void;
  /** Starts the seat's turn, with `message` as its line. */
  begin: (seatId: string, message?: string) => void;
  /** What the runner does for an analyst hired during the session. */
  onHire: (hired: (seat: TeamSeat) => void) => void;
  /** A line of the session that starts the seat's next turn. */
  give: (seatId: string, message: string) => void;
  /** Waits until every seat is idle and nothing waits that starts a turn. */
  settle: () => Promise<void>;
  /** Stops every session and waits for the turns to end. */
  stop: (error: Error) => Promise<void>;
  /** Marks the end of the session in the timeline and saves what each seat was shown. */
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
  /** What this run did, for `records/operations/<key>.json`. */
  operations: OperationsLog;
  log: (line: string) => void;
  /** The language of what the runner writes on the record. */
  language: ReportLanguage;
}

const filesSchema = z.object({
  files: z.array(
    z.object({
      path: z.string(),
      sha256: z.string(),
      content: z.string().optional(),
      version: z.number().optional(),
      staleSha256s: z.array(z.string()).optional(),
    }),
  ),
});
const openedSchema = z.object({
  meeting: z.object({ id: z.string(), date: z.string(), key: z.string() }),
  resumed: z.boolean(),
  endedCutOff: z.string().nullable(),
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
const alreadyBeganSchema = z.object({
  alreadyBegan: z.object({ key: z.string(), openedAt: z.string() }),
});

/**
 * Starts the team's work: the platform carries on the latest session when
 * it did not close, else begins a new one, dated today in New York. A
 * start of the daily job gives `dailyStartAt`, the instant of its time
 * today: the platform then begins a new session, ending a cut-off one as
 * it stands, or does nothing when a session began at or after that
 * instant, and then this gives null. Sets the session on the client, and
 * loads the team that the platform gives back into the roster.
 */
export async function openMeeting(
  deps: Pick<MeetingDeps, "platform" | "roster" | "log"> &
    Partial<Pick<MeetingDeps, "operations">>,
  dailyStartAt?: Date,
): Promise<Opened | null> {
  const { platform, roster, operations, log } = deps;
  const pm = roster.chair();
  // The platform keeps each seat's name to show it on the site, so it gets
  // the display name, not the name the seats see.
  const body = await platform.must(
    "open_meeting",
    {
      roster: roster.forOpen(),
      ...(dailyStartAt === undefined
        ? {}
        : { dailyStartAt: dailyStartAt.toISOString() }),
    },
    pm.id,
  );
  const already = alreadyBeganSchema.safeParse(body);
  if (already.success) {
    log(
      `Not a start of the daily job: the session ${already.data.alreadyBegan.key} began at ${new Date(already.data.alreadyBegan.openedAt).toLocaleString()}, after the job's time today. The team did not work.`,
    );
    return null;
  }
  const result = openedSchema.parse(body);
  platform.meetingId = result.meeting.id;
  if (operations !== undefined) operations.key = result.meeting.key;
  roster.load(result.team, result.formerAnalysts);
  if (result.endedCutOff !== null) {
    log(`Ended the session ${result.endedCutOff}, which was cut off.`);
  }
  log(
    `${result.resumed ? "Carried on" : "Began"} the session ${result.meeting.key} (${result.meeting.id}).`,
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
  const restored = await files.open(async (held) => {
    // The playbook's text decides the playbook line, so it always comes.
    const others = Object.fromEntries(
      Object.entries(held).filter(([path]) => path !== PLAYBOOK_PATH),
    );
    return filesSchema.parse(
      await platform.must("read_all_files", { held: others }, pm.id),
    ).files;
  });
  const platformFiles = restored.files;
  const meetings = await records.rebuild();
  const sent = platformFiles.filter(({ content }) => content !== undefined);
  log(
    `${String(platformFiles.length)} file(s) on the platform, ${String(sent.length)} sent with their content; written back: ${String(restored.team)} to files/, ${String(restored.own)} to the seats' own folders; records/: ${String(meetings)} meeting(s).`,
  );
  return platformFiles;
}

function json(value: unknown): string {
  return JSON.stringify(value, null, 1);
}

const NEW_YORK = "America/New_York";

function newYorkDate(at: Date): string {
  return exchangeDate(at, NEW_YORK);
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

/** `08:15`, the time in New York. */
function newYorkTime(at: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: NEW_YORK,
  }).format(at);
}

/**
 * The first line of a seat's first message: the date and time in New
 * York, and whether the market trades that day, or when it trades next.
 */
export function dateTimeLine(at: Date): string {
  const date = newYorkDate(at);
  const when = `${longDate(date)}, ${newYorkTime(at)} New York time.`;
  return isSession(date)
    ? `${when} Today is a trading day.`
    : `${when} The market is closed today. The next trading day is ${longDate(addSessions(date, 1))}.`;
}

/** What every seat is told of the playbook in its first message of a run; `files` is the team's folder. */
export function playbookLine(files: string): string {
  return `The fund's playbook is at ${files}/playbook.md. Read it before you start.`;
}

/** The parts that are given, one blank line apart. */
function paragraphs(...parts: (string | undefined)[]): string {
  return parts.filter((part) => part !== undefined).join("\n\n");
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

/** The note of a seat other than the chair for its first turn of a run: the date and time, the playbook line when the fund has a playbook, and its files that were set back. */
function seatNote(
  opened: Opened,
  playbook: string | undefined,
  seat: TeamSeat,
  at: Date,
): string {
  return [
    dateTimeLine(at),
    ...(playbook === undefined ? [] : [playbook]),
    ...setBackLines(opened, seat),
  ].join("\n\n");
}

const indexSchema = z.object({
  status: z.object({
    nav: z.number(),
    navAsOfClose: z.string().nullable(),
    positions: z.array(z.unknown()),
    waitingSplits: z.array(z.unknown()),
    orders: z.array(z.object({ status: z.string() })),
    notesFromTheTradingDeskSincePreviousSession: z.number(),
  }),
  reminders: z.object({ reminders: z.array(z.unknown()) }),
});

/** The counts that the portfolio manager's first message gives, from what its own tools answer. */
export interface SessionIndex {
  at: Date;
  nav: number;
  navAsOfClose: string | null;
  holdings: number;
  openOrders: number;
  waitingOrders: number;
  dueReminders: number;
  waitingSplits: number;
  deskNotes: number;
}

/** Reads the index as the portfolio manager's `get_status` and `get_reminders` answer now. */
export async function loadIndex(
  platform: PlatformClient,
  pmId: string,
): Promise<SessionIndex> {
  const at = platform.now();
  const { status, reminders } = indexSchema.parse({
    status: await platform.must("get_status", {}, pmId),
    reminders: await platform.must("get_reminders", { due: true }, pmId),
  });
  const count = (state: string) =>
    status.orders.filter((order) => order.status === state).length;
  return {
    at,
    nav: status.nav,
    navAsOfClose: status.navAsOfClose,
    holdings: status.positions.length,
    openOrders: count("open"),
    waitingOrders: count("proposed"),
    dueReminders: reminders.reminders.length,
    waitingSplits: status.waitingSplits.length,
    deskNotes: status.notesFromTheTradingDeskSincePreviousSession,
  };
}

function usd(amount: number): string {
  return amount.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/** The index lines, each with the tool that has the detail; a count of zero has no line. */
export function indexLines(index: SessionIndex): string[] {
  const counted = (n: number, line: string) => (n > 0 ? [line] : []);
  return [
    index.navAsOfClose !== null
      ? `Net asset value: USD ${usd(index.nav)}, at the close of ${longDate(index.navAsOfClose)} (get_status).`
      : index.holdings === 0
        ? `Net asset value: USD ${usd(index.nav)}, all in cash (get_status).`
        : `Net asset value: USD ${usd(index.nav)}, with the holdings at cost: no close of them is stored (get_status).`,
    ...counted(
      index.holdings,
      `Holdings: ${String(index.holdings)} (get_status).`,
    ),
    ...counted(
      index.openOrders,
      `Open orders: ${String(index.openOrders)} (get_orders).`,
    ),
    ...counted(
      index.waitingOrders,
      `Orders waiting for the risk officer's sign-off: ${String(index.waitingOrders)} (get_orders).`,
    ),
    ...counted(
      index.dueReminders,
      `Reminders due: ${String(index.dueReminders)} (get_reminders).`,
    ),
    ...counted(
      index.waitingSplits,
      `Splits not yet applied to the holdings: ${String(index.waitingSplits)} (get_status).`,
    ),
    ...counted(
      index.deskNotes,
      `Notes from the trading desk: ${String(index.deskNotes)} (get_orders).`,
    ),
  ];
}

/**
 * The portfolio manager's first message of a run: the date and time, the
 * playbook line when the fund has a playbook, the index of where the fund
 * stands, in counts only, and the files set back.
 */
export function openingMessage(
  index: SessionIndex,
  playbook: string | undefined,
  setBack: readonly string[] = [],
): string {
  return [
    dateTimeLine(index.at),
    playbook,
    `Where things stand:\n${indexLines(index)
      .map((line) => `- ${line}`)
      .join("\n")}`,
    ...setBack,
  ]
    .filter((part) => part !== undefined)
    .join("\n\n");
}

/**
 * Runs one session in one process. First the start, which carries on the
 * latest session when it did not close and else begins a new one, and
 * gives the team. Only the portfolio manager starts: its first message is
 * the date and time, the playbook line and the index of where the fund
 * stands, also when the session carries on. Every other seat, an analyst
 * hired during the session too, starts when something arrives for it, and
 * its first message of the run gives the date and time and the playbook
 * line before what arrived. After that the program only reacts: a message
 * or speech starts the turn of an idle colleague, an order goes to the
 * risk officer and the decision to the portfolio manager, until no one
 * has work left (`finishDay`). At the end, and when it interrupts the
 * session on a failure of the program, it adds this run to the operations
 * log. A session that carries on shows each seat what it was not shown,
 * tells it what it wrote before, and repeats no work.
 */
export async function runMeeting(
  deps: MeetingDeps,
  {
    dailyStartAt,
    opened: openedBefore,
  }: {
    dailyStartAt?: Date;
    /** The start, when the caller made it. */
    opened?: Opened;
  } = {},
): Promise<void> {
  const { seats, folders, roster, operations, platform, log } = deps;
  const pm = roster.chair();
  const atOpen = openedBefore ?? (await openMeeting(deps, dailyStartAt));
  if (atOpen === null) return;
  const { key } = atOpen.meeting;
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
    const cutOff = cutOffMeeting(
      timelineLines(folders, key),
      opened.meeting.id,
    );
    await seats.open();
    const workOf = (seat: TeamSeat) =>
      opened.resumed
        ? earlierWork(platform, opened.meeting.id, seat, roster)
        : Promise.resolve(undefined);
    const noteOnFirstTurn = (seat: TeamSeat) => {
      let noted = false;
      seats.beforeTurn(seat.id, async () => {
        if (noted) return;
        const work = await workOf(seat);
        seats.noteFor(
          seat.id,
          paragraphs(
            seatNote(opened, playbook, seat, platform.now()),
            ...(seats.started(seat.id)
              ? [
                  seatResumeLine(cutOff),
                  earlierToday(
                    seats.record(),
                    seat,
                    roster,
                    seats.shownBefore(seat.id),
                  ),
                ]
              : []),
            work,
          ),
        );
        noted = true;
      });
    };
    seats.onHire(noteOnFirstTurn);
    for (const seat of roster.seats) {
      if (seat.id !== pm.id) noteOnFirstTurn(seat);
    }
    seats.noteFor(
      pm.id,
      paragraphs(
        openingMessage(
          await loadIndex(platform, pm.id),
          playbook,
          setBackLines(opened, pm),
        ),
        ...(seats.started(pm.id)
          ? [
              resumeLine(cutOff, roster),
              earlierToday(
                seats.record(),
                pm,
                roster,
                seats.shownBefore(pm.id),
              ),
            ]
          : []),
        await workOf(pm),
      ),
    );
    seats.begin(pm.id);

    const closed = await finishDay(deps, key);
    await seats.closed("closed");
    const run = operations.finish("closed");
    if (run) await deps.records.addOperationsRun(key, run);
    await deps.records.meetingEnded();
    log(
      `Ended. Live orders: ${String(closed.live.length)}, waiting for a sign-off: ${String(closed.waiting.length)}, vetoed: ${String(closed.vetoed.length)}, cancelled: ${String(closed.cancelled.length)}.`,
    );
    for (const order of closed.live) log(`  live: ${json(order)}`);
  } catch (error) {
    deps.platform.stopWaiting();
    const unsolved = seats.unsolved();
    await seats.stop(error instanceof Error ? error : new Error(String(error)));
    await seats.closed("interrupted");
    await interruptMeeting(deps, pm.id, error, unsolved);
    throw error;
  }
}

/**
 * Marks the meeting as interrupted, with a note that says why and the
 * seats that could not work (`unsolved`, as a close gives them), adds the
 * run to the operations log when `operations` is given, and writes the
 * records again, as far as the platform answers.
 */
export async function interruptMeeting(
  deps: Pick<MeetingDeps, "platform" | "records" | "log" | "language"> &
    Partial<Pick<MeetingDeps, "operations">>,
  pmId: string,
  error: unknown,
  unsolved: readonly { seatId: string; reason: string }[] = [],
): Promise<void> {
  const { platform, records, operations, log, language } = deps;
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
            ? pmDownNote(error.reason, language)
            : sayIn(language)(
                `This session's work was interrupted (${name}).`,
                `这段工作被打断了（${name}）。`,
              ),
        unsolved,
      },
      pmId,
    );
    if (interrupted.ok) {
      log("Interrupted the session. A start by hand carries it on.");
    }
  } catch {
    // The platform may be what failed; the meeting then stays open and a
    // later run resumes it the same way.
  }
  const run = operations?.finish("interrupted");
  if (operations?.key !== undefined && run) {
    await records.addOperationsRun(operations.key, run);
  }
  await records.meetingEnded();
}
