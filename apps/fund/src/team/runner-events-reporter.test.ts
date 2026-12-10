import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  RunnerEventsReporter,
  type RunnerEventsReport,
} from "./runner-events-reporter.ts";
import type { ServerAnswer } from "./server-client.ts";

const OK: ServerAnswer = { ok: true, body: {} };

function reporter(answers: (() => Promise<ServerAnswer>)[]) {
  const sent: (number | "beat")[][] = [];
  const logged: string[] = [];
  const made = new RunnerEventsReporter({
    send: (report: RunnerEventsReport) => {
      sent.push(
        report.lines.map((line) =>
          line.event === "beat" ? "beat" : line.line,
        ),
      );
      return (answers.shift() ?? (() => Promise.resolve(OK)))();
    },
    log: (line) => logged.push(line),
  });
  return { made, sent, logged };
}

describe("RunnerEventsReporter", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("after a failed send, sends the same lines again together with the lines that arrived meanwhile, and sends a beat when nothing happens", async () => {
    const { made, sent } = reporter([
      () => Promise.reject(new TypeError("fetch failed")),
      () => Promise.resolve({ ok: false, status: 503, body: "" }),
    ]);
    made.add("2026-12-02T10:00:00.000Z", "pm", "turn_start", { turn: 1 });
    await vi.advanceTimersByTimeAsync(1_000);
    made.add("2026-12-02T10:00:01.000Z", "pm", "tool", { name: "bash" });
    await vi.advanceTimersByTimeAsync(20_000);
    expect(sent).toEqual([[0], [0, 1], [0, 1]]);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(sent.at(-1)).toEqual(["beat"]);
    await made.close();
  });

  it("stops for good, with one line in the log, when the server does not know the tool", async () => {
    const { made, sent, logged } = reporter([
      () => Promise.resolve({ ok: false, status: 404, body: {} }),
    ]);
    made.add("2026-12-02T10:00:00.000Z", "pm", "turn_start", { turn: 1 });
    await vi.advanceTimersByTimeAsync(1_000);
    made.add("2026-12-02T10:00:01.000Z", "pm", "turn_end", { turn: 1 });
    await vi.advanceTimersByTimeAsync(120_000);
    expect(sent).toEqual([[0]]);
    expect(logged).toHaveLength(1);
  });

  it("drops the lines that the server denies and goes on, also when the send or the log throws", async () => {
    const sent: number[][] = [];
    const answers: (() => Promise<ServerAnswer>)[] = [
      () => Promise.resolve({ ok: false, status: 400, body: {} }),
      () => {
        throw new Error("thrown before a promise");
      },
    ];
    const made = new RunnerEventsReporter({
      send: (report) => {
        sent.push(report.lines.map((line) => line.line));
        return (answers.shift() ?? (() => Promise.resolve(OK)))();
      },
      log: () => {
        throw new Error("the log failed");
      },
    });
    made.add("2026-12-02T10:00:00.000Z", "pm", "turn_start", { turn: 1 });
    await vi.advanceTimersByTimeAsync(1_000);
    made.add("2026-12-02T10:00:01.000Z", "pm", "turn_end", { turn: 1 });
    await vi.advanceTimersByTimeAsync(30_000);
    expect(sent.slice(0, 3)).toEqual([[0], [1], [1]]);
    await made.close();
  });

  it("closes within seconds while a send never answers", async () => {
    const { made } = reporter([() => new Promise<ServerAnswer>(() => {})]);
    made.add("2026-12-02T10:00:00.000Z", "pm", "turn_start", { turn: 1 });
    await vi.advanceTimersByTimeAsync(1_000);
    let closed = false;
    void made.close().then(() => {
      closed = true;
    });
    await vi.advanceTimersByTimeAsync(3_000);
    expect(closed).toBe(true);
  });
});
