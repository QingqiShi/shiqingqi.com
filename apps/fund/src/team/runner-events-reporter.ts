import {
  RUNNER_EVENTS_VERSION,
  type RunnerEventItem,
} from "#src/fund/runner/runner-event-item.ts";
import type { RunnerEvent, RunnerEventFields } from "./runner-events.ts";
import { SegmentWriter, type SegmentRequest } from "./segment-writer.ts";
import type { ServerAnswer } from "./server-client.ts";

const TICK_MS = 1_000;
/** The writer sends at most this often. */
const SEND_MS = 5_000;
const BEAT_MS = 15_000;
const FIRST_PAUSE_MS = 5_000;
const LONGEST_PAUSE_MS = 60_000;
const CLOSE_MS = 3_000;

/** One write of this runner process's events stream (`write_events_segment`). */
export type EventsSegment = SegmentRequest<RunnerEventItem> & {
  v: typeof RUNNER_EVENTS_VERSION;
  processStartedAt: string;
};

export interface RunnerEventsReporterOptions {
  /** Sends one write with a time limit of its own. It may reject. */
  send: (segment: EventsSegment) => Promise<ServerAnswer>;
  log: (line: string) => void;
  segmentBytes?: number;
}

/**
 * Writes the runner events of a runner process to its events stream on the
 * server (`streams/segment-name.ts`), at most every 5 seconds, so that the
 * page of a running team session shows who is busy and how full each
 * agent's context window is, and a replay shows them later. When nothing
 * happens for 15 seconds it adds a `beat`, so the page knows that the runner
 * is alive. The runner process never waits for it and never fails because
 * of it. While the server cannot take a write, the events wait, in at most
 * 8 full segments; past that, the oldest go. It stops writing to a server
 * that takes no events. Its timers do not keep the process alive.
 */
export class RunnerEventsReporter {
  readonly #options: RunnerEventsReporterOptions;
  readonly #processStartedAt = new Date().toISOString();
  readonly #writer: SegmentWriter<RunnerEventItem>;
  readonly #timer: NodeJS.Timeout;
  #sending: Promise<void> | undefined;
  #changed = false;
  #off = false;
  #closing: Promise<void> | undefined;
  #sentAt = 0;
  #addedAt = Date.now();
  #notBefore = 0;
  #pause = FIRST_PAUSE_MS;

  constructor(options: RunnerEventsReporterOptions) {
    this.#options = options;
    this.#writer = new SegmentWriter({
      send: (request) =>
        options.send({
          v: RUNNER_EVENTS_VERSION,
          processStartedAt: this.#processStartedAt,
          ...request,
        }),
      sizeOf: (item) => JSON.stringify(item).length,
      denied: (status) => {
        this.#say(
          `   (the site denied some runner events, answer ${String(status)}: the page of this team session may show the wrong agents as busy)`,
        );
      },
      ...(options.segmentBytes === undefined
        ? {}
        : { segmentBytes: options.segmentBytes }),
    });
    this.#writer.start(0);
    this.#timer = setInterval(() => {
      this.#tick();
    }, TICK_MS);
    this.#timer.unref();
  }

  add(
    at: string,
    agent: string | undefined,
    event: RunnerEvent | "beat",
    fields: RunnerEventFields,
  ): void {
    if (this.#off) return;
    if (this.#writer.full) this.#writer.dropOldest();
    const line = this.#writer.toLine;
    this.#writer.add(line + 1, [
      {
        at,
        ...(agent === undefined ? {} : { agent }),
        event,
        fields,
      },
    ]);
    this.#addedAt = Date.now();
    this.#changed = true;
  }

  /** Sends what waits and seals the last segment, for `CLOSE_MS` at most, then stops reporting. A second call waits for the first. */
  close(): Promise<void> {
    this.#closing ??= this.#close();
    return this.#closing;
  }

  async #close(): Promise<void> {
    clearInterval(this.#timer);
    const flush = async () => {
      await this.#sending;
      if (this.#off) return;
      this.#writer.seal();
      await this.#send();
    };
    let limit: NodeJS.Timeout | undefined;
    await Promise.race([
      flush(),
      new Promise<void>((resolve) => {
        limit = setTimeout(resolve, CLOSE_MS);
        limit.unref();
      }),
    ]);
    clearTimeout(limit);
    this.#off = true;
  }

  #tick(): void {
    if (this.#off || this.#sending !== undefined) return;
    const now = Date.now();
    if (now < this.#notBefore || now - this.#sentAt < SEND_MS) return;
    if (!this.#changed) {
      if (now - this.#addedAt < BEAT_MS) return;
      this.add(new Date(now).toISOString(), undefined, "beat", {});
    }
    void this.#send();
  }

  /** Sends what the server does not have yet. Never rejects. */
  #send(): Promise<void> {
    this.#changed = false;
    this.#sentAt = Date.now();
    const sending = this.#writer
      .flush()
      .then((outcome) => {
        if (outcome === "done") {
          this.#pause = FIRST_PAUSE_MS;
          return;
        }
        if (outcome === "later") {
          this.#changed = true;
          this.#notBefore = Date.now() + this.#pause;
          this.#pause = Math.min(this.#pause * 2, LONGEST_PAUSE_MS);
          return;
        }
        this.#off = true;
        clearInterval(this.#timer);
        this.#say(
          outcome === "off"
            ? "   (the site does not take runner events: the page of this team session will not show who is busy)"
            : "   (another runner process writes this runner process's events: this one stops)",
        );
      })
      .catch(() => {
        this.#changed = true;
      })
      .finally(() => {
        this.#sending = undefined;
      });
    this.#sending = sending;
    return sending;
  }

  /** Logs a line. A log that fails must not stop the reporting. */
  #say(line: string): void {
    try {
      this.#options.log(line);
    } catch {
      // The line is lost, and the events still go to the server.
    }
  }
}
