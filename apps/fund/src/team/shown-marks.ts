import { emptySeen, type Marks, type SeatMarks } from "./seat-marks.ts";
import type { Seen } from "./types.ts";

const KINDS = ["positions", "orders", "decisions"] as const;

function add(into: Seen, from: Seen): void {
  for (const kind of KINDS) {
    const target: Set<number | string> = into[kind];
    for (const item of from[kind]) target.add(item);
  }
}

function remove(from: Seen, items: Seen): void {
  for (const kind of KINDS) {
    const target: Set<number | string> = from[kind];
    for (const item of items[kind]) target.delete(item);
  }
}

/**
 * What each seat was shown: in this run, for the seat's own session, which
 * decides what goes into its turns; and today on any run, kept on disk,
 * which decides whether something still waits for it.
 */
export class ShownMarks {
  readonly #session = new Map<string, Seen>();
  #marks: Marks = { seen: new Map(), started: new Set() };
  #file: SeatMarks | undefined;

  load(file: SeatMarks): void {
    this.#file = file;
    this.#marks = file.load();
  }

  /** True when a seat started its day on an earlier run. */
  get resumed(): boolean {
    return this.#marks.started.size > 0;
  }

  started(seatId: string): boolean {
    return this.#marks.started.has(seatId);
  }

  start(seatId: string): void {
    this.#marks.started.add(seatId);
  }

  session(seatId: string): Seen {
    const seen = this.#session.get(seatId) ?? emptySeen();
    this.#session.set(seatId, seen);
    return seen;
  }

  day(seatId: string): Seen {
    const seen = this.#marks.seen.get(seatId) ?? emptySeen();
    this.#marks.seen.set(seatId, seen);
    return seen;
  }

  mark(seatId: string, seen: Seen): void {
    add(this.session(seatId), seen);
    add(this.day(seatId), seen);
  }

  takeBack(seatId: string, seen: Seen): void {
    remove(this.session(seatId), seen);
    remove(this.day(seatId), seen);
  }

  /** Saves what each seat was shown today, less what `running` gives for it. */
  save(running: (seatId: string) => Seen | undefined): Promise<void> {
    if (this.#file === undefined) return Promise.resolve();
    const seen = new Map<string, Seen>();
    for (const [seatId, day] of this.#marks.seen) {
      const kept = emptySeen();
      add(kept, day);
      const skip = running(seatId);
      if (skip !== undefined) remove(kept, skip);
      seen.set(seatId, kept);
    }
    return this.#file.save({ seen, started: this.#marks.started });
  }
}
