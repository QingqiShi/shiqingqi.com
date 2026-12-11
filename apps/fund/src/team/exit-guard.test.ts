import { EventEmitter } from "node:events";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ExitGuard, type GuardedProcess } from "./exit-guard.ts";
import { RunnerEventsReporter } from "./runner-events-reporter.ts";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

/** A process whose events the test emits, and which records what the guard did to it. */
function fakeProcess() {
  const emitter = new EventEmitter();
  const steps: string[] = [];
  const codes: number[] = [];
  const process: GuardedProcess = {
    on: (event, listener) => {
      emitter.on(event, listener);
    },
    off: (event, listener) => {
      emitter.off(event, listener);
    },
    setExitCode: (code) => {
      codes.push(code);
    },
    exit: (code) => {
      steps.push(`exit ${String(code)}`);
    },
  };
  return { emitter, steps, codes, process };
}

/** A runner events reporter whose server stores every write, and which notes each write in `steps`. */
function eventsReporter(steps: string[]) {
  return new RunnerEventsReporter({
    send: ({ sealed, items }) => {
      steps.push(
        `write ${String(items.length)} ${sealed ? "sealed" : "unsealed"}`,
      );
      return Promise.resolve({
        ok: true,
        body: {
          written: true,
          name: "segment",
          etag: `"${String(steps.length)}"`,
        },
      });
    },
    log: () => {},
  });
}

describe("ExitGuard", () => {
  it("seals the runner events before it exits when Ctrl-C's winding down never ends", async () => {
    const { emitter, steps, codes, process } = fakeProcess();
    const reporter = eventsReporter(steps);
    const stopped: Error[] = [];
    const guard = new ExitGuard({ log: () => {}, process });
    guard.watch({
      stop: (error) => stopped.push(error),
      close: () => reporter.close(),
    });
    reporter.add(new Date().toISOString(), "pm", "turn_start", { turn: 1 });

    // pnpm turns Ctrl-C into SIGINT and then SIGTERM.
    emitter.emit("SIGINT", "SIGINT");
    emitter.emit("SIGTERM", "SIGTERM");
    await vi.advanceTimersByTimeAsync(9_999);
    expect(steps).not.toContain("exit 130");
    await vi.advanceTimersByTimeAsync(1);
    await vi.runOnlyPendingTimersAsync();

    expect(stopped).toHaveLength(1);
    expect(guard.stoppedBy(stopped[0])).toBe(true);
    expect(codes).toEqual([130]);
    expect(steps.slice(-2)).toEqual(["write 1 sealed", "exit 130"]);
  });

  it("stops the team session with an uncaught error, which counts as a failure", () => {
    const { emitter, codes, process } = fakeProcess();
    const stopped: Error[] = [];
    const guard = new ExitGuard({ log: () => {}, process });
    guard.watch({
      stop: (error) => stopped.push(error),
      close: () => Promise.resolve(),
    });

    const error = new TypeError("broken");
    emitter.emit("uncaughtException", error);

    expect(stopped).toEqual([error]);
    expect(guard.stoppedBy(error)).toBe(false);
    expect(codes).toEqual([1]);
  });
});
