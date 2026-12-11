import type { BlobStore } from "../blobs/types.ts";
import {
  RUNNER_EVENTS_VERSION,
  type RunnerEventItem,
} from "../runner/runner-event-item.ts";
import { ServerError } from "../server-error.ts";
import {
  writeSegment,
  type SegmentAnswer,
  type SegmentWrite,
} from "../streams/write-segment.ts";
import { eventsFolder } from "./events-folder.ts";

/**
 * Writes a segment of the events stream of a runner process
 * (`writeSegment`). An item's line is its place in the stream: the
 * segment's `fromLine` plus its index in the segment.
 */
export async function writeEventsSegment(
  blobs: BlobStore | null,
  {
    teamSessionId,
    processStartedAt,
    segment,
  }: {
    teamSessionId: string;
    processStartedAt: string;
    segment: SegmentWrite<RunnerEventItem>;
  },
): Promise<SegmentAnswer> {
  if (blobs === null) {
    throw new ServerError(
      503,
      "not_configured",
      "This server keeps no runner events.",
    );
  }
  const { fromLine, toLine, items } = segment;
  if (fromLine + items.length > toLine) {
    throw new ServerError(
      400,
      "invalid_input",
      "The input is not valid: a segment holds at most toLine - fromLine items.",
    );
  }
  return writeSegment(
    blobs,
    eventsFolder(teamSessionId, Date.parse(processStartedAt)),
    RUNNER_EVENTS_VERSION,
    segment,
    (events) => Date.parse(events[0].at),
  );
}
