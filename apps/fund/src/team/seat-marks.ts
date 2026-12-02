import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { writeAtomically } from "#src/research/research-file.ts";
import type { TeamFolders } from "./team-folders.ts";
import type { Seen } from "./types.ts";

const seenSchema = z.object({
  positions: z.array(z.number()),
  orders: z.array(z.string()),
  decisions: z.array(z.string()),
});
const marksSchema = z.object({
  meeting: z.string(),
  seen: z.record(z.string(), seenSchema),
  started: z.array(z.string()),
});

export interface Marks {
  /** For each seat, what it was shown in the session. */
  seen: Map<string, Seen>;
  /** The seats whose first turn of the session ended well. */
  started: Set<string>;
}

export function emptySeen(): Seen {
  return { positions: new Set(), orders: new Set(), decisions: new Set() };
}

/**
 * What each seat was shown in the session, by record position and order
 * id, in `seats/shown-<key>.json`, which no seat can read, so that a
 * carried-on session knows what still waits for each seat. A file of
 * another session (a database started again) counts as none.
 */
export class SeatMarks {
  readonly #file: string;
  readonly #meetingId: string;
  #writing: Promise<void> = Promise.resolve();
  #next: string | undefined;

  constructor(folders: TeamFolders, key: string, meetingId: string) {
    this.#file = path.join(folders.seats, `shown-${key}.json`);
    this.#meetingId = meetingId;
  }

  load(): Marks {
    const marks: Marks = { seen: new Map(), started: new Set() };
    if (!existsSync(this.#file)) return marks;
    const read = marksSchema.safeParse(
      JSON.parse(readFileSync(this.#file, "utf8")),
    );
    if (!read.success || read.data.meeting !== this.#meetingId) return marks;
    for (const [seat, seen] of Object.entries(read.data.seen)) {
      marks.seen.set(seat, {
        positions: new Set(seen.positions),
        orders: new Set(seen.orders),
        decisions: new Set(seen.decisions),
      });
    }
    for (const seat of read.data.started) marks.started.add(seat);
    return marks;
  }

  /** Writes the marks; writes in a row keep only the newest. */
  save(marks: Marks): Promise<void> {
    this.#next = `${JSON.stringify({
      meeting: this.#meetingId,
      seen: Object.fromEntries(
        [...marks.seen].map(([seat, seen]) => [
          seat,
          {
            positions: [...seen.positions].toSorted((a, b) => a - b),
            orders: [...seen.orders].toSorted(),
            decisions: [...seen.decisions].toSorted(),
          },
        ]),
      ),
      started: [...marks.started],
    })}\n`;
    const write = this.#writing.then(async () => {
      const body = this.#next;
      this.#next = undefined;
      if (body !== undefined) {
        await writeAtomically(this.#file, body, new Date());
      }
    });
    this.#writing = write.catch(() => {});
    return write;
  }
}
