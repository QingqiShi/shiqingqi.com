import {
  appendFileSync,
  existsSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { z } from "zod";
import type { TeamFolders } from "./team-folders.ts";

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

  constructor(file: string | undefined) {
    this.#file = file;
  }

  /** The session's timeline; starts the file again when it holds another session. */
  static open(folders: TeamFolders, key: string, meetingId: string): Timeline {
    const file = timelineFile(folders, key);
    const first = existsSync(file)
      ? readFileSync(file, "utf8").split("\n", 1)[0]
      : "";
    if (!holdsMeeting(first, meetingId)) writeFileSync(file, "");
    return new Timeline(file);
  }

  event(
    event: TimelineEvent,
    seat?: string,
    fields: TimelineFields = {},
  ): void {
    if (this.#file === undefined) return;
    const line = {
      t: new Date().toISOString(),
      ...(seat === undefined ? {} : { seat }),
      event,
      ...fields,
    };
    appendFileSync(this.#file, `${JSON.stringify(line)}\n`);
  }
}
