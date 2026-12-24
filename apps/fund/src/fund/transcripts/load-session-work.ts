import "server-only";
import type { BlobStore } from "../blobs/types.ts";
import { transcriptEntryIds } from "../runner/transcript-entry-ids.ts";
import { eventsOrFallback } from "../runner-events/list-event-processes.ts";
import { segmentPathname } from "../streams/segment-name.ts";
import { decodeSegment, listStreams } from "../streams/write-segment.ts";
import {
  feedEntries,
  startedSubagents,
  workItems,
  type FeedTranscript,
  type WorkItem,
} from "../ui/work-items.ts";
import { transcriptFolder, transcriptItems } from "./transcript-folder.ts";

async function readTranscript(
  blobs: BlobStore,
  teamSessionId: string,
  agent: string,
): Promise<FeedTranscript> {
  const streams = await listStreams(
    blobs,
    `transcripts/${teamSessionId}/${agent}/`,
  );
  const read = await Promise.all(
    [...streams].flatMap(([agentSession, segments]) =>
      segments.map(async ({ name }) => {
        const stored = await blobs.read(
          segmentPathname(
            transcriptFolder(teamSessionId, agent, agentSession),
            name,
          ),
        );
        const entries =
          stored?.bytes == null
            ? []
            : feedEntries(transcriptItems(decodeSegment(stored.bytes)));
        return { entries, ids: transcriptEntryIds(agentSession, entries) };
      }),
    ),
  );
  return {
    entries: read.flatMap(({ entries }) => entries),
    ids: read.flatMap(({ ids }) => ids),
  };
}

/** The work of a team session that is over, from the transcripts of its manager `pm` and of the sub-agents that it sent. Null when they could not be read: the page then reads them itself. */
export async function loadSessionWork(
  blobs: BlobStore | null,
  teamSessionId: string,
  pm: string,
): Promise<WorkItem[] | null> {
  if (blobs === null) return [];
  return eventsOrFallback<WorkItem[] | null>(async () => {
    const manager = await readTranscript(blobs, teamSessionId, pm);
    const helpers = await Promise.all(
      startedSubagents(manager.entries).map(async (subagent) => ({
        subagent,
        transcript: await readTranscript(blobs, teamSessionId, subagent.id),
      })),
    );
    return workItems(manager, helpers);
  }, null);
}
