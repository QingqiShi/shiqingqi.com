import { constants } from "node:os";

/** The signals that stop a runner process. Ctrl-C under pnpm reaches it as SIGINT, then SIGTERM. */
const STOP_SIGNALS = ["SIGINT", "SIGTERM", "SIGHUP"] as const;

/** How long a stopped runner process may take to wind down before it closes the reports itself and exits. launchd kills a job 20 s after it sends SIGTERM, and closing the reports takes up to 5 s. */
const WIND_DOWN_MS = 10_000;

/** What the guard needs of the process: its events, its exit code and its exit. */
export interface GuardedProcess {
  on: (event: string, listener: (value: unknown) => void) => void;
  off: (event: string, listener: (value: unknown) => void) => void;
  setExitCode: (code: number) => void;
  exit: (code: number) => void;
}

const nodeProcess: GuardedProcess = {
  on: (event, listener) => {
    process.on(event, listener);
  },
  off: (event, listener) => {
    process.off(event, listener);
  },
  setExitCode: (code) => {
    process.exitCode = code;
  },
  exit: (code) => {
    process.exit(code);
  },
};

/** The team session that the guard stops. */
export interface GuardedSession {
  /** Stops the team's work with `error`, so that the runner process winds down the way it does after a failure. */
  stop: (error: Error) => void;
  /** Sends what the runner events and the transcripts hold, and seals them, within their own time limits. */
  close: () => Promise<void>;
}

export interface ExitGuardOptions {
  log: (line: string) => void;
  process?: GuardedProcess;
  windDownMs?: number;
}

/**
 * Keeps a runner process from ending before its reports (the runner events
 * and the transcripts) are closed. From `watch` until `release`, a stop
 * signal or an uncaught error stops the team session's work, and the
 * runner process winds down through the same path as after a failure: it
 * closes the reports, interrupts the team session and exits with the
 * signal's code, or 1 after an uncaught error. When winding down takes
 * longer than `windDownMs`, the guard closes the reports itself and exits.
 */
export class ExitGuard {
  readonly #log: (line: string) => void;
  readonly #process: GuardedProcess;
  readonly #windDownMs: number;
  readonly #signalled = new Error("stopped");
  #listeners: [string, (value: unknown) => void][] = [];
  #stopping = false;

  constructor({
    log,
    process = nodeProcess,
    windDownMs = WIND_DOWN_MS,
  }: ExitGuardOptions) {
    this.#log = log;
    this.#process = process;
    this.#windDownMs = windDownMs;
  }

  /** True once a signal or an uncaught error stopped the team session. */
  get stopping(): boolean {
    return this.#stopping;
  }

  /** Starts guarding the team session. */
  watch(session: GuardedSession): void {
    for (const signal of STOP_SIGNALS) {
      this.#listen(signal, () => {
        if (this.#stopping) return;
        this.#log(`Stopped by ${signal}: interrupting the team session.`);
        this.#stop(session, 128 + constants.signals[signal], this.#signalled);
      });
    }
    this.#listen("uncaughtException", (thrown) => {
      const error =
        thrown instanceof Error ? thrown : new Error(String(thrown));
      this.#log(
        `An uncaught error stops the team session: ${error.stack ?? error.message}`,
      );
      if (!this.#stopping) this.#stop(session, 1, error);
    });
  }

  /** True when `error` is how a stop signal ended the team session's work, which is not a failure. */
  stoppedBy(error: unknown): boolean {
    return error === this.#signalled;
  }

  /** Stops guarding. Call it once the reports are closed. */
  release(): void {
    for (const [event, listener] of this.#listeners) {
      this.#process.off(event, listener);
    }
    this.#listeners = [];
  }

  #listen(event: string, listener: (value: unknown) => void): void {
    this.#process.on(event, listener);
    this.#listeners.push([event, listener]);
  }

  #stop(session: GuardedSession, code: number, error: Error): void {
    this.#stopping = true;
    this.#process.setExitCode(code);
    session.stop(error);
    const windDown = setTimeout(() => {
      this.#log(
        `The runner process did not wind down within ${String(this.#windDownMs / 1000)} s: it sends what the reports hold, then exits.`,
      );
      void session
        .close()
        .catch(() => {})
        .finally(() => {
          this.#process.exit(code);
        });
    }, this.#windDownMs);
    windDown.unref();
  }
}
