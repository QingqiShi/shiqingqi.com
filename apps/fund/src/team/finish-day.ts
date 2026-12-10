import { z } from "zod";
import { type ReportLanguage, sayIn } from "#src/fund/trade-log/say-in.ts";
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
 * The portfolio manager is down when no one has work left: the run
 * interrupts the session instead of ending it, so that a start by hand
 * can carry it on.
 */
export class PmDownError extends Error {
  override name = "PmDownError";
  readonly reason: string;

  constructor(reason: string) {
    super(`The portfolio manager could not work: ${reason}`);
    this.reason = reason;
  }
}

/** The note on the record when the session is interrupted because the portfolio manager could not work. */
export function pmDownNote(reason: string, language: ReportLanguage): string {
  return sayIn(language)(
    `Work stopped because the portfolio manager could not work (${reason}).`,
    `基金经理无法工作（${reason}），工作停了下来。`,
  );
}

/**
 * The portfolio manager's reminder, once a session, when no one has work
 * left and there are no minutes; `files` is the team's folder.
 */
export function wrapUpLine(files: string, key: string): string {
  return `No one has work left. If this session's work is done, file its minutes at ${files}/minutes/${key}.md.`;
}

/**
 * The minutes that the PM wrote in `files/minutes/<key>.md`, read through
 * the sandbox; undefined when the file has a NUL character, which the
 * platform refuses.
 */
export async function writtenMinutes(
  folders: TeamFolders,
  key: string,
): Promise<string | undefined> {
  const file = `minutes/${key}.md`;
  const bytes = (await readTeamFiles(folders, [file])).get(file);
  const text = bytes?.toString("utf8").trim();
  return text === undefined || text === "" || text.includes("\u0000")
    ? undefined
    : text;
}

/**
 * From the portfolio manager's start to the end of the session. The
 * program only reacts until no one has work left. Then the portfolio
 * manager is told once of each order that the risk officer has neither
 * approved nor vetoed. Else the session ends with the minutes in
 * `files/minutes/<key>.md`; when there are none, the portfolio manager is
 * reminded once, and the next time no one has work left the session ends
 * with the minutes file, or with no minutes: the program puts nothing in
 * their place. When the portfolio manager is down, it throws `PmDownError`
 * as soon as no seat is at work, and the session is interrupted, not
 * ended. `unsolved` names each seat that is down at the end. Gives what
 * the platform answered.
 */
export async function finishDay(
  deps: Pick<
    MeetingDeps,
    "seats" | "platform" | "folders" | "roster" | "usage" | "log"
  > & {
    /** The session's minutes file, undefined when it is absent, blank or not text; read through the sandbox when not given. */
    readMinutes?: () => Promise<string | undefined>;
  },
  key: string,
): Promise<z.infer<typeof closedSchema>> {
  const { seats, platform, folders, roster, usage, log } = deps;
  const readMinutes = deps.readMinutes ?? (() => writtenMinutes(folders, key));
  const pm = roster.chair();
  const pmDown = () => seats.unsolved().find(({ seatId }) => seatId === pm.id);
  const told = new Set<string>();
  let reminded = false;
  let minutes: string | null;
  for (;;) {
    await seats.settle();
    const down = pmDown();
    if (down !== undefined) {
      log("The portfolio manager is down: the session is interrupted.");
      throw new PmDownError(down.reason);
    }
    const unsigned = (await unsignedOrders(platform, pm.id)).filter(
      (order) => !told.has(order.id),
    );
    if (unsigned.length > 0) {
      for (const order of unsigned) told.add(order.id);
      seats.give(pm.id, unsignedLine(unsigned));
      continue;
    }
    const written = await readMinutes();
    if (written !== undefined || reminded) {
      if (written === undefined) {
        log(
          `files/minutes/${key}.md is absent, empty or not text: the session ends with no minutes.`,
        );
      }
      minutes = written ?? null;
      break;
    }
    log("No one has work left and there are no minutes yet.");
    reminded = true;
    seats.give(pm.id, wrapUpLine(folders.files, key));
  }
  log(
    `Turns that only heard speech in this run: ${String(seats.hearingTurns)}.`,
  );
  const unsolved = seats.unsolved().map(({ seatId, reason }) => ({
    seatId,
    reason,
  }));
  for (const { seatId, reason } of unsolved) {
    log(`Still down at the end: ${seatId} (${reason}).`);
  }
  return closedSchema.parse(
    await platform.must(
      "close_meeting",
      { minutes, usage: usage.summary(), unsolved },
      pm.id,
    ),
  );
}
