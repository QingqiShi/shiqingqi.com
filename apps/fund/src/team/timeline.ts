import {
  appendFileSync,
  existsSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { z } from "zod";
import type { TeamFolders } from "./team-folders.ts";
import { TimelineReporter } from "./timeline-reporter.ts";
import type { TeamOptions } from "./types.ts";

/** The events of a session's timeline. */
export type TimelineEvent =
  | "day_open"
  | "day_close"
  | "turn_start"
  | "turn_end"
  | "tool"
  | "entry"
  | "shown"
  | "floor"
  | "floor_unused"
  | "meeting_start"
  | "meeting_end"
  | "order"
  | "seat_down"
  | "hired"
  | "dismissed";

/** Small fields of an event: ids, names, numbers. Never the text of what was said or written. */
export type TimelineFields = Record<
  string,
  string | number | boolean | readonly (string | number)[]
>;

/** One line of the timeline file, as `read-timeline.ts` reads it. */
export const timelineLineSchema = z
  .object({
    t: z.string(),
    seat: z.string().optional(),
    event: z.string(),
  })
  .loose();

const REPORT_LIMIT_MS = 5_000;

type TimelineOptions = Pick<
  TeamOptions,
  "folders" | "platform" | "roster" | "log"
>;

function holdsMeeting(line: string | undefined, meetingId: string): boolean {
  try {
    return (
      z.object({ meeting: z.string() }).parse(JSON.parse(line ?? ""))
        .meeting === meetingId
    );
  } catch {
    return false;
  }
}

export function timelineFile(folders: TeamFolders, key: string): string {
  return path.join(folders.seats, `timeline-${key}.jsonl`);
}

/** The lines of the session's timeline, none when there is no file. */
export function timelineLines(folders: TeamFolders, key: string): string[] {
  const file = timelineFile(folders, key);
  return existsSync(file) ? readFileSync(file, "utf8").split("\n") : [];
}

/**
 * The timeline of one session, for a replay: one JSON object per line in
 * `seats/timeline-<key>.jsonl`, which no seat can read. A file of another
 * session (a database started again) is started again; a carried-on
 * session adds to it.
 */
export class Timeline {
  readonly #file: string | undefined;
  readonly #reporter: TimelineReporter | undefined;

  constructor(file: string | undefined, reporter?: TimelineReporter) {
    this.#file = file;
    this.#reporter = reporter;
  }

  /**
   * The session's timeline; starts the file again when it holds another
   * session. Each line also goes to the platform, which the run never
   * waits for.
   */
  static open(
    { folders, platform, roster, log }: TimelineOptions,
    key: string,
    meetingId: string,
  ): Timeline {
    const file = timelineFile(folders, key);
    const first = existsSync(file)
      ? readFileSync(file, "utf8").split("\n", 1)[0]
      : "";
    if (!holdsMeeting(first, meetingId)) writeFileSync(file, "");
    const reporter = new TimelineReporter({
      send: (report) =>
        platform.once(
          "report_timeline",
          report,
          roster.chair().id,
          REPORT_LIMIT_MS,
        ),
      log,
    });
    return new Timeline(file, reporter);
  }

  event(
    event: TimelineEvent,
    seat?: string,
    fields: TimelineFields = {},
  ): void {
    if (this.#file === undefined) return;
    const t = new Date().toISOString();
    const line = {
      t,
      ...(seat === undefined ? {} : { seat }),
      event,
      ...fields,
    };
    appendFileSync(this.#file, `${JSON.stringify(line)}\n`);
    this.#reporter?.add(t, seat, event, fields);
  }

  /** Gives the site the lines it does not have yet, for a few seconds at most, and reports no more. */
  async close(): Promise<void> {
    await this.#reporter?.close();
  }
}
