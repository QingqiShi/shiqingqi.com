import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { localBlobStore } from "../blobs/local-blob-store.ts";
import type { BlobStore } from "../blobs/types.ts";
import type { RunnerEventItem } from "../runner/runner-event-item.ts";
import { segmentPathname } from "../streams/segment-name.ts";
import { decodeSegment, listSegments } from "../streams/write-segment.ts";
import { backfillProcess, mergeEvents } from "./backfill-process.ts";
import { contextReadings } from "./context-readings.ts";
import { eventItems } from "./event-items.ts";
import { eventsFolder } from "./events-folder.ts";
import { writeEventsSegment } from "./write-events-segment.ts";

const TEAM_SESSION = "11111111-1111-4111-8111-111111111111";
const STARTED = "2026-06-01T12:00:00.000Z";
const SEGMENT_BYTES = 300;

let dir: string;
let store: BlobStore;

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "events-backfill-"));
  store = localBlobStore(dir);
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

const at = (second: number) =>
  new Date(Date.parse(STARTED) + second * 1_000).toISOString();

function turns(count: number): RunnerEventItem[] {
  return Array.from({ length: count }, (_, turn) => ({
    at: at(turn),
    agent: "pm",
    event: "turn_start",
    fields: { turn },
  }));
}

const write = (segment: Parameters<typeof writeEventsSegment>[1]["segment"]) =>
  writeEventsSegment(store, {
    teamSessionId: TEAM_SESSION,
    processStartedAt: STARTED,
    segment,
  });

async function stored() {
  const folder = eventsFolder(TEAM_SESSION, Date.parse(STARTED));
  const segments = await listSegments(store, folder);
  const bodies = await Promise.all(
    segments.map(async ({ name }) =>
      decodeSegment(
        (await store.get(segmentPathname(folder, name))) ?? new Uint8Array(),
      ),
    ),
  );
  return {
    sealed: bodies.every((body) => body.sealed),
    turns: bodies.flatMap((body) =>
      eventItems(body).map(({ fields }) => fields.turn),
    ),
    segments: bodies.length,
  };
}

describe("backfillProcess", () => {
  it("writes every event once as sealed segments; a dry run writes nothing, and a rerun after a stop writes only the rest", async () => {
    const events = turns(12);
    const options = { segmentBytes: SEGMENT_BYTES };

    const dry = await backfillProcess(write, events, {
      dryRun: true,
      ...options,
    });
    expect((await stored()).segments).toBe(0);

    let calls = 0;
    await expect(
      backfillProcess(
        (segment) => {
          calls++;
          if (calls > 2) throw new Error("the connection dropped");
          return write(segment);
        },
        events,
        { dryRun: false, ...options },
      ),
    ).rejects.toThrow();
    const rerun = await backfillProcess(write, events, {
      dryRun: false,
      ...options,
    });
    const again = await backfillProcess(write, events, {
      dryRun: false,
      ...options,
    });

    expect(dry).toMatchObject({ kind: "would_write" });
    expect(rerun).toMatchObject({ kind: "done" });
    expect(again).toMatchObject({ kind: "done", written: 0 });
    const result = await stored();
    expect(result.turns).toEqual(events.map(({ fields }) => fields.turn));
    expect(result.sealed).toBe(true);
    expect(result.segments).toBeGreaterThan(2);
  });

  it("refuses a stream that a runner process wrote itself", async () => {
    await write({
      name: null,
      etag: null,
      fromLine: 0,
      toLine: 1,
      sealed: false,
      items: turns(1),
    });

    expect(
      await backfillProcess(write, turns(3), { dryRun: false }),
    ).toMatchObject({ kind: "refused" });
    expect((await stored()).turns).toEqual([0]);
  });
});

it("orders a process's rows by time and line, with each context reading after the rows of its instant", () => {
  const row = (second: number, line: number, event: string) => ({
    at: new Date(at(second)),
    line,
    agent: "pm",
    event,
    fields: {},
  });
  const reading: RunnerEventItem = {
    at: at(1),
    agent: "pm",
    event: "context",
    fields: {},
  };

  expect(
    mergeEvents(
      [row(2, 0, "turn_end"), row(1, 2, "tool"), row(1, 1, "turn_start")],
      [reading],
    ).map(({ event }) => event),
  ).toEqual(["turn_start", "tool", "context", "turn_end"]);
});

it("reads one context reading per response of the main agent, in the runner process it falls in, with the limits of that process and its compactions so far", () => {
  const later = Date.parse(at(100));
  const line = (fields: Record<string, unknown>) => JSON.stringify(fields);
  const response = (second: number, id: string, tokens: number) =>
    line({
      type: "assistant",
      timestamp: at(second),
      message: {
        id,
        usage: {
          input_tokens: tokens,
          cache_read_input_tokens: 1,
          cache_creation_input_tokens: 2,
        },
      },
    });
  const readings = contextReadings(
    [
      {
        teamSessionId: TEAM_SESSION,
        agent: "pm",
        lines: [
          response(1, "m1", 10),
          response(1, "m1", 10),
          line({
            type: "assistant",
            isSidechain: true,
            timestamp: at(2),
            message: { id: "s1", usage: { input_tokens: 5 } },
          }),
          line({
            type: "system",
            subtype: "compact_boundary",
            timestamp: at(3),
          }),
          response(4, "m2", 20),
          "not json",
          response(101, "m3", 30),
        ],
      },
    ],
    new Map([[TEAM_SESSION, [Date.parse(STARTED), later]]]),
    [
      { from: 0, window: 1_000, compactAt: 900 },
      { from: later, window: 500, compactAt: 400 },
    ],
  );

  expect(
    [...readings].map(([key, items]) => [
      key.split("/")[1],
      items.map(({ fields }) => fields),
    ]),
  ).toEqual([
    [
      String(Date.parse(STARTED)),
      [
        { tokens: 13, window: 1_000, compactAt: 900, compactions: 0 },
        { tokens: 23, window: 1_000, compactAt: 900, compactions: 1 },
      ],
    ],
    [
      String(later),
      [{ tokens: 33, window: 500, compactAt: 400, compactions: 0 }],
    ],
  ]);
});
