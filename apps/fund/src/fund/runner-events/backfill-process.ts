import type { RunnerEventItem } from "../runner/runner-event-item.ts";
import { SEGMENT_BYTES, segmentName } from "../streams/segment-name.ts";
import type { SegmentAnswer, SegmentWrite } from "../streams/write-segment.ts";

/** A runner event as `runner_events` holds it. */
export interface RunnerEventRow {
  at: Date;
  line: number;
  agent: string | null;
  event: string;
  fields: RunnerEventItem["fields"];
}

/** The rows of a runner process in the order `(at, line)`, with the context readings merged in by time, each after the rows of its instant. */
export function mergeEvents(
  rows: readonly RunnerEventRow[],
  readings: readonly RunnerEventItem[],
): RunnerEventItem[] {
  const keyed = [
    ...rows.map((row) => ({
      at: row.at.getTime(),
      rank: 0,
      order: row.line,
      item: {
        at: row.at.toISOString(),
        ...(row.agent === null ? {} : { agent: row.agent }),
        event: row.event,
        fields: row.fields,
      },
    })),
    ...readings.map((item, index) => ({
      at: Date.parse(item.at),
      rank: 1,
      order: index,
      item,
    })),
  ];
  keyed.sort((a, b) => a.at - b.at || a.rank - b.rank || a.order - b.order);
  return keyed.map(({ item }) => item);
}

interface Cut {
  name: string;
  fromLine: number;
  toLine: number;
  items: RunnerEventItem[];
}

/** The sealed segments of a stream of `events`, cut as the runner cuts them: a segment ends before the event that would take it past `segmentBytes` of JSON. */
export function cutEvents(
  events: readonly RunnerEventItem[],
  segmentBytes = SEGMENT_BYTES,
): Cut[] {
  const cuts: Cut[] = [];
  let bytes = 0;
  events.forEach((item, line) => {
    const size = JSON.stringify(item).length + 1;
    const current = cuts.at(-1);
    if (current === undefined || bytes + size > segmentBytes) {
      cuts.push({
        name: segmentName(line, Date.parse(item.at)),
        fromLine: line,
        toLine: line + 1,
        items: [item],
      });
      bytes = size;
      return;
    }
    current.items.push(item);
    current.toLine = line + 1;
    bytes += size;
  });
  return cuts;
}

export type BackfillOutcome =
  /** Every segment is written now, by this run or an earlier one; `written` counts this run's. */
  | { kind: "done"; segments: number; written: number }
  /** With `dryRun`: what a real run would write. */
  | { kind: "would_write"; segments: number; written: number }
  /** The stream holds segments that are not this backfill's, so it writes nothing to it. */
  | { kind: "refused"; reason: string };

/**
 * Writes the events of one runner process as the sealed segments of its
 * events stream, through `write` (`write_events_segment`). It never writes
 * over a segment. A stream that already holds segments is continued only
 * when its last segment is one of this backfill's own, so a rerun picks up
 * where an earlier one stopped; any other stream is refused.
 */
export async function backfillProcess(
  write: (segment: SegmentWrite<RunnerEventItem>) => Promise<SegmentAnswer>,
  events: readonly RunnerEventItem[],
  { dryRun, segmentBytes }: { dryRun: boolean; segmentBytes?: number },
): Promise<BackfillOutcome> {
  const cuts = cutEvents(events, segmentBytes);
  const same = (
    tail: Extract<SegmentAnswer, { written: false }>["tail"],
    cut: Cut | undefined,
  ) =>
    tail !== null &&
    cut !== undefined &&
    tail.sealed &&
    tail.name === cut.name &&
    tail.fromLine === cut.fromLine &&
    tail.toLine === cut.toLine;
  const probe = await write({
    name: null,
    etag: null,
    fromLine: 0,
    toLine: 0,
    sealed: false,
    items: [],
  });
  if (probe.written) throw new Error("A probe must not write.");
  let start = 0;
  if (probe.tail !== null) {
    const { tail } = probe;
    const index = cuts.findIndex((cut) => cut.name === tail.name);
    if (!same(tail, cuts[index])) {
      return {
        kind: "refused",
        reason: `its last segment ${tail.name} is not one this backfill writes`,
      };
    }
    start = index + 1;
  }
  const left = cuts.slice(start);
  if (dryRun) {
    return { kind: "would_write", segments: cuts.length, written: left.length };
  }
  for (const cut of left) {
    const answer = await write({
      name: null,
      etag: null,
      fromLine: cut.fromLine,
      toLine: cut.toLine,
      sealed: true,
      items: cut.items,
    });
    if (!answer.written && !same(answer.tail, cut)) {
      return {
        kind: "refused",
        reason: `segment ${cut.name} is in the way of another`,
      };
    }
  }
  return { kind: "done", segments: cuts.length, written: left.length };
}
