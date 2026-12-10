import type { RunnerEvent, RunnerEventFields } from "./runner-events.ts";
import type { ServerAnswer } from "./server-client.ts";

const TICK_MS = 1_000;
const BEAT_MS = 15_000;
const BATCH = 500;
const KEPT = 2_000;
const FIRST_PAUSE_MS = 5_000;
const LONGEST_PAUSE_MS = 15_000;
const CLOSE_MS = 3_000;
/** The answers of a server that will take no report of this runner process: it does not know the tool, or not this runner. */
const NO_REPORTS = new Set([401, 403, 404]);
/** The answers that say to send the same lines again later. */
const LATER = new Set([408, 429]);

export interface ReportedLine {
  line: number;
  at: string;
  agent?: string;
  /** A runner event, or `beat`: the runner process lives and nothing happened. */
  event: RunnerEvent | "beat";
  fields: RunnerEventFields;
}

export interface RunnerEventsReport {
  /** The instant at which this runner process started its runner events. */
  processStartedAt: string;
  lines: ReportedLine[];
}

export interface RunnerEventsReporterOptions {
  /** Sends one report with a time limit of its own. It may reject. */
  send: (report: RunnerEventsReport) => Promise<ServerAnswer>;
  log: (line: string) => void;
}

/**
 * Gives the server the lines of a runner process's events about once a
 * second, so that the page of a running team session shows who is busy.
 * The runner process never waits for it and never fails with it: a report
 * that the server cannot take now is sent again later, the lines kept
 * meanwhile are limited, lines that the server denies are dropped, and a
 * server that takes no report gets no more. Its timers do not keep the
 * process alive.
 */
export class RunnerEventsReporter {
  readonly #options: RunnerEventsReporterOptions;
  readonly #processStartedAt = new Date().toISOString();
  readonly #timer: NodeJS.Timeout;
  #waiting: ReportedLine[] = [];
  #nextLine = 0;
  #sending: Promise<boolean> | undefined;
  #off = false;
  #denied = false;
  #heardAt = Date.now();
  #notBefore = 0;
  #pause = FIRST_PAUSE_MS;

  constructor(options: RunnerEventsReporterOptions) {
    this.#options = options;
    this.#timer = setInterval(() => {
      this.#tick();
    }, TICK_MS);
    this.#timer.unref();
  }

  add(
    at: string,
    agent: string | undefined,
    event: ReportedLine["event"],
    fields: RunnerEventFields,
  ): void {
    if (this.#off) return;
    this.#waiting.push({
      line: this.#nextLine++,
      at,
      ...(agent === undefined ? {} : { agent }),
      event,
      fields,
    });
    if (this.#waiting.length > KEPT) {
      this.#waiting.splice(0, this.#waiting.length - KEPT);
    }
  }

  /** Sends what waits, for `CLOSE_MS` at most, and reports no more. */
  async close(): Promise<void> {
    clearInterval(this.#timer);
    const flush = async () => {
      await this.#sending;
      while (!this.#off && this.#waiting.length > 0) {
        if (!(await this.#send())) return;
      }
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
    if (now < this.#notBefore) return;
    if (this.#waiting.length === 0) {
      if (now - this.#heardAt < BEAT_MS) return;
      this.add(new Date(now).toISOString(), undefined, "beat", {});
    }
    void this.#send();
  }

  /** Sends the oldest lines that wait; true when they wait no more. It never rejects. */
  #send(): Promise<boolean> {
    const lines = this.#waiting.slice(0, BATCH);
    const sending = Promise.resolve()
      .then(() =>
        this.#options.send({ processStartedAt: this.#processStartedAt, lines }),
      )
      .then((answer) => this.#answered(answer, lines))
      .catch(() => this.#later())
      .finally(() => {
        this.#sending = undefined;
      });
    this.#sending = sending;
    return sending;
  }

  #answered(answer: ServerAnswer, lines: readonly ReportedLine[]): boolean {
    if (!answer.ok && (answer.status >= 500 || LATER.has(answer.status))) {
      return this.#later();
    }
    if (!answer.ok && NO_REPORTS.has(answer.status)) {
      this.#off = true;
      this.#waiting = [];
      clearInterval(this.#timer);
      this.#options.log(
        `   (the site does not take the runner events, answer ${String(answer.status)}: the page of this team session will not show who is busy)`,
      );
      return false;
    }
    const last = lines.at(-1)?.line ?? -1;
    this.#waiting = this.#waiting.filter((line) => line.line > last);
    this.#heardAt = Date.now();
    this.#pause = FIRST_PAUSE_MS;
    if (!answer.ok && !this.#denied) {
      this.#denied = true;
      this.#options.log(
        `   (the site denied lines of the runner events, answer ${String(answer.status)}: the page of this team session may show who is busy wrongly)`,
      );
    }
    return true;
  }

  #later(): boolean {
    this.#notBefore = Date.now() + this.#pause;
    this.#pause = Math.min(this.#pause * 2, LONGEST_PAUSE_MS);
    return false;
  }
}
