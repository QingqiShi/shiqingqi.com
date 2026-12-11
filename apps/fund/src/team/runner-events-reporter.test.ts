import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sameEtag } from "#src/fund/blobs/same-etag.ts";
import type { BlobStore } from "#src/fund/blobs/types.ts";
import { eventItems } from "#src/fund/runner-events/event-items.ts";
import { writeEventsSegment } from "#src/fund/runner-events/write-events-segment.ts";
import { ServerError } from "#src/fund/server-error.ts";
import { decodeSegment, listStreams } from "#src/fund/streams/write-segment.ts";
import {
  RunnerEventsReporter,
  type EventsSegment,
} from "./runner-events-reporter.ts";
import type { ServerAnswer } from "./server-client.ts";

const TEAM_SESSION = "11111111-1111-4111-8111-111111111111";

/** A blob store in memory, so that the fake timers drive every write. */
function memoryStore(): BlobStore & { blobs: Map<string, Uint8Array> } {
  const blobs = new Map<string, Uint8Array>();
  const etagOf = (bytes: Uint8Array) =>
    `"${createHash("sha256").update(bytes).digest("hex").slice(0, 32)}"`;
  return {
    blobs,
    put: (pathname, bytes) => {
      blobs.set(pathname, bytes);
      return Promise.resolve();
    },
    get: (pathname) => Promise.resolve(blobs.get(pathname) ?? null),
    delete: (pathnames) => {
      for (const pathname of pathnames) blobs.delete(pathname);
      return Promise.resolve();
    },
    create: (pathname, bytes) => {
      if (blobs.has(pathname)) return Promise.resolve(null);
      blobs.set(pathname, bytes);
      return Promise.resolve({ etag: etagOf(bytes) });
    },
    replace: (pathname, bytes, etag) => {
      const current = blobs.get(pathname);
      if (current === undefined || !sameEtag(etagOf(current), etag)) {
        return Promise.resolve(null);
      }
      blobs.set(pathname, bytes);
      return Promise.resolve({ etag: etagOf(bytes) });
    },
    read: (pathname) => {
      const bytes = blobs.get(pathname);
      return Promise.resolve(
        bytes === undefined ? null : { bytes, etag: etagOf(bytes) },
      );
    },
    list: (prefix) =>
      Promise.resolve(
        [...blobs]
          .filter(([pathname]) => pathname.startsWith(prefix))
          .map(([pathname, bytes]) => ({
            pathname,
            size: bytes.length,
            etag: etagOf(bytes),
          })),
      ),
  };
}

let store: ReturnType<typeof memoryStore>;

beforeEach(() => {
  vi.useFakeTimers();
  store = memoryStore();
});

afterEach(() => {
  vi.useRealTimers();
});

/** The server's own handling of `write_events_segment`. */
async function server({
  v: _v,
  processStartedAt,
  ...segment
}: EventsSegment): Promise<ServerAnswer> {
  try {
    return {
      ok: true,
      body: await writeEventsSegment(store, {
        teamSessionId: TEAM_SESSION,
        processStartedAt,
        segment,
      }),
    };
  } catch (error) {
    if (!(error instanceof ServerError)) throw error;
    return {
      ok: false,
      status: error.status,
      body: { error: { code: error.code } },
    };
  }
}

function reporter(
  answer: (
    segment: EventsSegment,
  ) => ServerAnswer | Promise<ServerAnswer> = server,
  log: (line: string) => void = () => {},
) {
  const sent: EventsSegment[] = [];
  const sentAt = new Set<number>();
  const made = new RunnerEventsReporter({
    send: (segment) => {
      sent.push(segment);
      sentAt.add(Date.now());
      return Promise.resolve().then(() => answer(segment));
    },
    log,
    segmentBytes: 300,
  });
  return { made, sent, sentAt };
}

/** The events as the store has them, with whether each one's segment is sealed. */
async function stream() {
  const streams = await listStreams(store, `events/${TEAM_SESSION}/`);
  return [...streams.values()].flatMap((segments) =>
    segments.flatMap(({ name }) => {
      const pathname = [...store.blobs.keys()].find((key) =>
        key.includes(name),
      );
      const body = decodeSegment(
        store.blobs.get(pathname ?? "") ?? new Uint8Array(),
      );
      return eventItems(body).map(({ event, fields }) => ({
        event: event === "beat" ? "beat" : `${event} ${String(fields.turn)}`,
        sealed: body.sealed,
      }));
    }),
  );
}

const at = (second: number) =>
  new Date(Date.UTC(2026, 11, 2, 10, 0, second)).toISOString();

describe("RunnerEventsReporter", () => {
  it("writes every event once and in order, across segments, at most every 5 seconds, with a beat when nothing happens, and seals the stream at close", async () => {
    const { made, sent, sentAt } = reporter();
    for (let turn = 1; turn <= 20; turn++) {
      made.add(at(turn), "pm", "turn_start", { turn });
      await vi.advanceTimersByTimeAsync(1_000);
    }
    expect(sentAt.size).toBeLessThanOrEqual(5);
    await vi.advanceTimersByTimeAsync(20_000);
    await made.close();

    const stored = await stream();
    expect(stored.map(({ event }) => event)).toEqual([
      ...Array.from(
        { length: 20 },
        (_, index) => `turn_start ${String(index + 1)}`,
      ),
      "beat",
    ]);
    expect(
      new Set(sent.map(({ processStartedAt }) => processStartedAt)).size,
    ).toBe(1);
    expect(stored.every(({ sealed }) => sealed)).toBe(true);
  });

  it("keeps the events while the server cannot take them, then writes them in order", async () => {
    let down = true;
    const { made } = reporter((segment) =>
      down ? { ok: false, status: 503, body: "" } : server(segment),
    );
    made.add(at(0), "pm", "turn_start", { turn: 1 });
    await vi.advanceTimersByTimeAsync(10_000);
    made.add(at(10), "pm", "turn_end", { turn: 1 });
    down = false;
    await vi.advanceTimersByTimeAsync(60_000);
    await made.close();

    expect((await stream()).map(({ event }) => event).slice(0, 2)).toEqual([
      "turn_start 1",
      "turn_end 1",
    ]);
  });

  it("drops only the events of a denied write and goes on, also when the send or the log throws", async () => {
    let calls = 0;
    const { made } = reporter(
      (segment) => {
        calls++;
        if (calls === 2) throw new Error("thrown before an answer");
        return segment.items.some(({ fields }) => fields.turn === 2)
          ? {
              ok: false,
              status: 400,
              body: { error: { code: "invalid_input" } },
            }
          : server(segment);
      },
      () => {
        throw new Error("the log failed");
      },
    );
    made.add(at(0), "pm", "turn_start", { turn: 1 });
    await vi.advanceTimersByTimeAsync(6_000);
    made.add(at(6), "pm", "turn_start", { turn: 2 });
    await vi.advanceTimersByTimeAsync(20_000);
    made.add(at(26), "pm", "turn_start", { turn: 3 });
    await vi.advanceTimersByTimeAsync(6_000);
    await made.close();

    expect(
      (await stream())
        .map(({ event }) => event)
        .filter((event) => event !== "beat"),
    ).toEqual(["turn_start 1", "turn_start 3"]);
  });

  it("stops for good, with one line in the log, when the server does not know the tool", async () => {
    const logged: string[] = [];
    const { made, sent } = reporter(
      () => ({ ok: false, status: 404, body: {} }),
      (line) => logged.push(line),
    );
    made.add(at(0), "pm", "turn_start", { turn: 1 });
    await vi.advanceTimersByTimeAsync(6_000);
    made.add(at(6), "pm", "turn_end", { turn: 1 });
    await vi.advanceTimersByTimeAsync(120_000);
    await made.close();

    expect(sent).toHaveLength(1);
    expect(logged).toHaveLength(1);
  });

  it("closes within seconds while a write never answers", async () => {
    const { made } = reporter(() => new Promise<ServerAnswer>(() => {}));
    made.add(at(0), "pm", "turn_start", { turn: 1 });
    await vi.advanceTimersByTimeAsync(6_000);
    let closed = false;
    void made.close().then(() => {
      closed = true;
    });
    await vi.advanceTimersByTimeAsync(3_000);
    expect(closed).toBe(true);
  });
});
