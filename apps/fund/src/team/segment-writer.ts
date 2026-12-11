import { z } from "zod";
import { SEGMENT_BYTES } from "#src/fund/streams/segment-name.ts";
import type { ServerAnswer } from "./server-client.ts";

/** What the server's segment tools take, besides the stream's own fields. */
export interface SegmentRequest<T> {
  name: string | null;
  etag: string | null;
  fromLine: number;
  toLine: number;
  sealed: boolean;
  items: T[];
}

/** How a send ended: everything is stored; the server cannot take it now; it takes nothing from this runner process; or this stream is another writer's. */
export type Outcome = "done" | "later" | "off" | "stopped";

/** The statuses that mean the server takes nothing from this runner process: it does not know the tool, or does not know this runner. */
const NO_WRITES = new Set([401, 403, 404]);
/** The statuses that mean the same write should be sent again later. */
const LATER = new Set([408, 429]);
/** How many times one flush tries a segment that the server answered with a newer stored version. */
const TRIES = 3;

const tailSchema = z.object({
  name: z.string(),
  fromLine: z.number().int().min(0),
  toLine: z.number().int().min(0),
  sealed: z.boolean(),
  etag: z.string(),
});
const answerSchema = z.union([
  z.object({ written: z.literal(true), name: z.string(), etag: z.string() }),
  z.object({ written: z.literal(false), tail: tailSchema.nullable() }),
]);
const deniedSchema = z.object({ error: z.object({ code: z.string() }) });

export type Tail = z.infer<typeof tailSchema>;

interface Segment<T> {
  fromLine: number;
  toLine: number;
  items: T[];
  bytes: number;
  sealed: boolean;
  /** The stored blob's name and etag; null until the segment is created. */
  name: string | null;
  etag: string | null;
  /** How many of `items` the server accepted in its last write of the segment. */
  accepted: number;
  /** The `toLine` and `sealed` of the last write that the server accepted. */
  sentToLine: number;
  sentSealed: boolean;
}

/** True when the server has the segment as it is now, or when it has nothing to store. */
function stored<T>(segment: Segment<T>): boolean {
  return (
    segment.items.length === 0 ||
    (segment.sentToLine >= segment.toLine &&
      segment.sentSealed === segment.sealed &&
      segment.accepted === segment.items.length)
  );
}

function emptySegment<T>(fromLine: number): Segment<T> {
  return {
    fromLine,
    toLine: fromLine,
    items: [],
    bytes: 0,
    sealed: false,
    name: null,
    etag: null,
    accepted: 0,
    sentToLine: fromLine,
    sentSealed: false,
  };
}

export interface SegmentWriterOptions<T> {
  /** Sends one write of the stream with its own time limit. It may reject. */
  send: (request: SegmentRequest<T>) => Promise<ServerAnswer>;
  /** The bytes of an item as JSON. */
  sizeOf: (item: T) => number;
  /** Called once, the first time the server denies a write of this stream. */
  denied: (status: number) => void;
  segmentBytes?: number;
  /** How many full segments may wait to be sent before `full` says to stop adding lines. */
  maxWaiting?: number;
}

/**
 * Writes one segmented stream (`streams/segment-name.ts`) for its runner: it
 * gathers the stream's lines into segments of about `segmentBytes` of JSON,
 * creates each segment, replaces the last one with its whole content when
 * new lines arrive, and seals it once full. It rewrites only segments that
 * it created itself, and each write names the etag of its last one, so a
 * late resend never replaces newer content.
 *
 * When a write fails for now, the segments wait, up to `maxWaiting` full
 * ones, and go in order at the next `flush`. When the server denies a
 * write, the writer drops the items added since the server last accepted
 * that segment, leaves the segment as the server has it, and goes on in a
 * new segment.
 */
export class SegmentWriter<T> {
  readonly #options: SegmentWriterOptions<T>;
  readonly #bytes: number;
  #waiting: Segment<T>[] = [];
  #current: Segment<T> | undefined;
  #denied = false;

  constructor(options: SegmentWriterOptions<T>) {
    this.#options = options;
    this.#bytes = options.segmentBytes ?? SEGMENT_BYTES;
  }

  /** True once `start` named the line where the writer's first segment begins. */
  get known(): boolean {
    return this.#current !== undefined;
  }

  /** True while so many full segments wait to be sent that no more lines should be added. */
  get full(): boolean {
    return this.#waiting.length >= (this.#options.maxWaiting ?? 8);
  }

  /** The line after the last one added. */
  get toLine(): number {
    return this.#current?.toLine ?? 0;
  }

  /** Asks the server for the stream's last segment, before this writer writes anything. */
  async probe(): Promise<{ tail: Tail | null } | "later" | "off"> {
    try {
      const answer = await this.#options.send({
        name: null,
        etag: null,
        fromLine: 0,
        toLine: 0,
        sealed: false,
        items: [],
      });
      const failed = this.#failure(answer);
      if (failed !== undefined) return failed === "denied" ? "off" : failed;
      const parsed = answerSchema.safeParse(answer.ok ? answer.body : null);
      if (!parsed.success || parsed.data.written) return "later";
      return { tail: parsed.data.tail };
    } catch {
      return "later";
    }
  }

  /** Starts the writer's first segment at `fromLine`. Lines before it are not this writer's. */
  start(fromLine: number): void {
    this.#current = emptySegment(fromLine);
  }

  /** Adds the items of the lines up to `toLine`. It seals the current segment first when they would not fit in it. */
  add(toLine: number, items: readonly T[]): void {
    const current = this.#current ?? emptySegment<T>(0);
    const size = items.reduce(
      (sum, item) => sum + this.#options.sizeOf(item) + 1,
      0,
    );
    let segment = current;
    if (items.length > 0 && segment.items.length > 0) {
      if (segment.bytes + size > this.#bytes) {
        segment.sealed = true;
        this.#waiting.push(segment);
        segment = emptySegment(segment.toLine);
      }
    }
    segment.items.push(...items);
    segment.bytes += size;
    segment.toLine = Math.max(segment.toLine, toLine);
    this.#current = segment;
  }

  /** Seals the current segment, so that the stream's lines so far are final. A segment with no items is not stored. */
  seal(): void {
    const current = this.#current;
    if (current === undefined || current.items.length === 0) return;
    current.sealed = true;
    this.#waiting.push(current);
    this.#current = emptySegment(current.toLine);
  }

  /** Drops the oldest waiting segment. The stream then has no segment for its lines. */
  dropOldest(): void {
    this.#waiting.shift();
  }

  /** Sends what the server does not have yet, in order. Never rejects. */
  async flush(): Promise<Outcome> {
    for (;;) {
      const segment = this.#waiting.at(0) ?? this.#current;
      if (segment === undefined) return "done";
      if (stored(segment)) {
        if (segment !== this.#waiting.at(0)) return "done";
        this.#waiting.shift();
        continue;
      }
      const outcome = await this.#store(segment);
      if (outcome !== "done") return outcome;
    }
  }

  /** Stores one segment as it is when this starts. "done" when the server has that, or when the segment was dropped. */
  async #store(segment: Segment<T>): Promise<Outcome> {
    for (let tries = 0; tries < TRIES; tries++) {
      if (stored(segment)) return "done";
      const items = segment.items.slice();
      const { toLine, sealed } = segment;
      let answer: ServerAnswer;
      try {
        answer = await this.#options.send({
          name: segment.name,
          etag: segment.etag,
          fromLine: segment.fromLine,
          toLine,
          sealed,
          items,
        });
      } catch {
        return "later";
      }
      const failed = this.#failure(answer);
      if (failed === "denied") {
        if (!this.#denied) {
          this.#denied = true;
          this.#options.denied(answer.ok ? 200 : answer.status);
        }
        // A write whose answer was lost may have stored more than `accepted` counts, so the segment is left as the server has it, and the stream goes on in a new one.
        segment.items = [];
        segment.bytes = 0;
        if (segment === this.#current) {
          this.#current = emptySegment(segment.toLine);
        }
        return "done";
      }
      if (failed !== undefined) return failed;
      const parsed = answerSchema.safeParse(answer.ok ? answer.body : null);
      if (!parsed.success) return "later";
      const written = parsed.data;
      if (written.written) {
        segment.name = written.name;
        segment.etag = written.etag;
        segment.accepted = items.length;
        segment.sentToLine = toLine;
        segment.sentSealed = sealed;
        return "done";
      }
      const { tail } = written;
      if (tail === null) {
        segment.name = null;
        segment.etag = null;
        continue;
      }
      if (tail.fromLine !== segment.fromLine) {
        // Another writer's segment is in the way: this stream is not this writer's to continue.
        this.#waiting = [];
        this.#current = undefined;
        return "stopped";
      }
      segment.name = tail.name;
      segment.etag = tail.etag;
      if (tail.sealed) {
        segment.accepted = segment.items.length;
        segment.sentToLine = segment.toLine;
        segment.sentSealed = true;
        segment.sealed = true;
        if (segment === this.#current)
          this.#current = emptySegment(tail.toLine);
        return "done";
      }
    }
    return "later";
  }

  /** Undefined when the server answered; otherwise what to do now. */
  #failure(answer: ServerAnswer): "later" | "off" | "denied" | undefined {
    if (answer.ok) return undefined;
    const code = deniedSchema.safeParse(answer.body).data?.error.code;
    if (
      NO_WRITES.has(answer.status) ||
      (answer.status === 503 && code === "not_configured")
    ) {
      return "off";
    }
    if (answer.status >= 500 || LATER.has(answer.status)) return "later";
    return "denied";
  }
}
