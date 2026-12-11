import "server-only";
import type { BlobStore } from "../blobs/types.ts";
import {
  eventsOrFallback,
  listEventProcesses,
  readProcess,
  type ReadProcess,
} from "./list-event-processes.ts";
import { processActivity, type ProcessActivity } from "./process-activity.ts";

/** What a running team session's page starts from: who is busy in its latest runner process, and where to go on reading that process's events. */
export interface LiveEvents {
  process: number;
  activity: ProcessActivity;
  tail: ReadProcess["tail"];
  /** The server's clock when it read them, in epoch milliseconds. */
  now: number;
}

/** Who is busy in the team session, from the events of its latest runner process. Null when no runner process wrote events. */
export async function loadLiveEvents(
  blobs: BlobStore | null,
  teamSessionId: string,
): Promise<LiveEvents | null> {
  if (blobs === null) return null;
  return eventsOrFallback(async () => {
    const latest = (await listEventProcesses(blobs, teamSessionId)).at(-1);
    if (latest === undefined) return null;
    const { events, tail } = await readProcess(blobs, teamSessionId, latest);
    return {
      process: latest.process,
      activity: processActivity(events),
      tail,
      now: Date.now(),
    };
  }, null);
}
