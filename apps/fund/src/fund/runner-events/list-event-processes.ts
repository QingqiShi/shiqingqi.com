import "server-only";
import type { BlobStore } from "../blobs/types.ts";
import type { RunnerEventItem } from "../runner/runner-event-item.ts";
import type { IndexedSegment } from "../streams/segment-name.ts";
import { segmentPathname } from "../streams/segment-name.ts";
import { decodeSegment, listStreams } from "../streams/write-segment.ts";
import { eventItems } from "./event-items.ts";
import { eventsFolder } from "./events-folder.ts";

/** The events stream of one runner process of a team session. */
export interface EventsProcess {
  /** When the runner process started, in epoch milliseconds: the name of its stream. */
  process: number;
  segments: IndexedSegment[];
}

/** The runner processes of the team session that wrote events, oldest first. */
export async function listEventProcesses(
  blobs: BlobStore,
  teamSessionId: string,
): Promise<EventsProcess[]> {
  const streams = await listStreams(blobs, `events/${teamSessionId}/`);
  return [...streams]
    .map(([name, segments]) => ({ process: Number(name), segments }))
    .filter(
      ({ process, segments }) =>
        Number.isSafeInteger(process) && segments.length > 0,
    )
    .sort((a, b) => a.process - b.process);
}

export interface ReadProcess {
  events: RunnerEventItem[];
  /** The last segment as read, for a reader that goes on from there: the line after its last event, its etag, and whether it was sealed. */
  tail: { name: string; after: number; etag: string; sealed: boolean };
}

/** Every event of a runner process's stream, in order. */
export async function readProcess(
  blobs: BlobStore,
  teamSessionId: string,
  { process, segments }: EventsProcess,
): Promise<ReadProcess> {
  const folder = eventsFolder(teamSessionId, process);
  const read = await Promise.all(
    segments.map(async ({ name, fromLine }) => {
      const stored = await blobs.read(segmentPathname(folder, name));
      const body = stored?.bytes == null ? null : decodeSegment(stored.bytes);
      const events = body === null ? [] : eventItems(body);
      return {
        events,
        tail: {
          name,
          after: fromLine + events.length,
          etag: stored?.etag ?? "",
          sealed: body?.sealed ?? false,
        },
      };
    }),
  );
  return {
    events: read.flatMap(({ events }) => events),
    tail: read[read.length - 1].tail,
  };
}

/** How long a page's server render waits for a session's streams before it renders without them. */
const RENDER_WAIT_MS = 8_000;

/** The result of `read`, or `fallback` when it fails or takes longer than a page's server render can wait: the page then renders without them, and a live page reads them itself. */
export async function eventsOrFallback<T>(
  read: () => Promise<T>,
  fallback: T,
): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      read(),
      new Promise<T>((resolve) => {
        timer = setTimeout(() => {
          resolve(fallback);
        }, RENDER_WAIT_MS);
      }),
    ]);
  } catch (error) {
    console.error("Could not read the streams of a session.", error);
    return fallback;
  } finally {
    clearTimeout(timer);
  }
}
