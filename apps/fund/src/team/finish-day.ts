import { z } from "zod";
import type { MeetingDeps } from "./run-meeting.ts";
import { readTeamFiles } from "./sandboxed-folder.ts";
import { unsignedLine, unsignedOrders } from "./sign-off-request.ts";
import type { TeamFolders } from "./team-folders.ts";

const closedSchema = z
  .object({
    live: z.array(z.object({ symbol: z.string() }).loose()),
    waiting: z.array(z.object({ symbol: z.string() }).loose()),
    vetoed: z.array(z.object({ symbol: z.string() }).loose()),
    cancelled: z.array(z.object({ symbol: z.string() }).loose()),
  })
  .loose();

/**
 * The portfolio manager is down when the day is quiet: the run interrupts
 * the day instead of closing it, so that a later run of the date carries on.
 */
export class PmDownError extends Error {
  override name = "PmDownError";
  readonly reason: string;

  constructor(reason: string) {
    super(`The portfolio manager could not work: ${reason}`);
    this.reason = reason;
  }
}

/** The note on the record when the day is interrupted because the portfolio manager could not work. */
export function pmDownNote(reason: string): string {
  return `Work stopped because the portfolio manager could not work (${reason}). Running the same date again carries on.`;
}

/**
 * The portfolio manager's turn when nothing is outstanding and its last
 * turn did not write today's minutes; `files` is the team's folder.
 */
export function wrapUpLine(files: string, date: string): string {
  return `The team has gone quiet. If the day's work is done, file today's minutes at ${files}/minutes/${date}.md.`;
}

/** The minutes that the PM wrote in `files/minutes/<date>.md`, read through the sandbox. */
export async function writtenMinutes(
  folders: TeamFolders,
  date: string,
): Promise<string | undefined> {
  const file = `minutes/${date}.md`;
  const bytes = (await readTeamFiles(folders, [file])).get(file);
  const text = bytes?.toString("utf8").trim();
  return text === undefined || text === "" ? undefined : text;
}

/**
 * From the moment every seat has started its day to the close. The
 * program only reacts until the day is quiet. Then the portfolio manager
 * is told once of each order of today that the risk officer has neither
 * approved nor vetoed, of today or an earlier day. Else the day closes with the minutes in
 * `files/minutes/<date>.md` if the portfolio manager's last turn wrote or
 * changed them (`minutesBeforePmTurn` gives them as they were before that
 * turn); else the portfolio manager gets a turn to wrap up first, and
 * when it causes no other turn, the day closes with the minutes file, or
 * with no minutes: the program puts nothing in their place. When the
 * portfolio manager is down, it throws `PmDownError` as soon as no seat is
 * at work, and the day is interrupted, not closed. `unsolved` names each
 * seat that is down at the close. Gives what the platform answered.
 */
export async function finishDay(
  deps: Pick<
    MeetingDeps,
    "seats" | "platform" | "folders" | "roster" | "usage" | "log"
  > & {
    /** Today's minutes file, undefined when it is absent or blank; read through the sandbox when not given. */
    readMinutes?: () => Promise<string | undefined>;
  },
  date: string,
  minutesBeforePmTurn: () => string | undefined,
): Promise<z.infer<typeof closedSchema>> {
  const { seats, platform, folders, roster, usage, log } = deps;
  const readMinutes = deps.readMinutes ?? (() => writtenMinutes(folders, date));
  const pm = roster.chair();
  const pmDown = () => seats.unsolved().find(({ seatId }) => seatId === pm.id);
  const told = new Set<string>();
  let wrapUpFrom: number | undefined;
  let minutes: string | null;
  for (;;) {
    await seats.settle();
    const down = pmDown();
    if (down !== undefined) {
      log("The portfolio manager is down: the day is interrupted.");
      throw new PmDownError(down.reason);
    }
    const unsigned = (await unsignedOrders(platform, pm.id)).filter(
      (order) => !told.has(order.id),
    );
    if (unsigned.length > 0) {
      for (const order of unsigned) told.add(order.id);
      seats.give(pm.id, unsignedLine(unsigned));
      wrapUpFrom = undefined;
      continue;
    }
    const written = await readMinutes();
    if (wrapUpFrom !== undefined && seats.turnsStarted <= wrapUpFrom + 1) {
      if (written === undefined) {
        log(
          `files/minutes/${date}.md is absent or empty: the day closes with no minutes.`,
        );
      }
      minutes = written ?? null;
      break;
    }
    if (written !== undefined && written !== minutesBeforePmTurn()) {
      minutes = written;
      break;
    }
    log(
      written === undefined
        ? "The day is quiet and there are no minutes yet."
        : "The day is quiet and the minutes are from before the portfolio manager's last turn.",
    );
    wrapUpFrom = seats.turnsStarted;
    seats.give(pm.id, wrapUpLine(folders.files, date));
  }
  log(
    `Turns that only heard speech in this run: ${String(seats.hearingTurns)}.`,
  );
  const unsolved = seats.unsolved().map(({ seatId, reason }) => ({
    seatId,
    reason,
  }));
  for (const { seatId, reason } of unsolved) {
    log(`Still down at the close: ${seatId} (${reason}).`);
  }
  return closedSchema.parse(
    await platform.must(
      "close_meeting",
      { minutes, usage: usage.summary(), unsolved },
      pm.id,
    ),
  );
}
