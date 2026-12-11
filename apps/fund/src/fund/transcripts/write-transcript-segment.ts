import type { BlobStore } from "../blobs/types.ts";
import {
  TRANSCRIPT_VERSION,
  type TranscriptEntry,
} from "../runner/transcript-entry.ts";
import { ServerError } from "../server-error.ts";
import {
  writeSegment,
  type SegmentAnswer,
  type SegmentWrite,
} from "../streams/write-segment.ts";
import { transcriptFolder } from "./decode-transcript.ts";

/**
 * Writes a segment of the transcript stream of one of the agent's agent
 * sessions (`writeSegment`). Each entry carries the line of the agent
 * session's transcript file that it comes from, which must be in the
 * segment's lines.
 */
export async function writeTranscriptSegment(
  blobs: BlobStore | null,
  {
    teamSessionId,
    agent,
    agentSessionId,
    segment,
  }: {
    teamSessionId: string;
    agent: string;
    agentSessionId: string;
    segment: SegmentWrite<TranscriptEntry>;
  },
): Promise<SegmentAnswer> {
  if (blobs === null) {
    throw new ServerError(
      503,
      "not_configured",
      "This server keeps no transcripts.",
    );
  }
  const { fromLine, toLine, items } = segment;
  if (items.some((entry) => entry.line < fromLine || entry.line >= toLine)) {
    throw new ServerError(
      400,
      "invalid_input",
      "The input is not valid: every entry's line must be at least fromLine and less than toLine.",
    );
  }
  return writeSegment(
    blobs,
    transcriptFolder(teamSessionId, agent, agentSessionId),
    TRANSCRIPT_VERSION,
    segment,
    (entries) => Date.parse(entries[0].at),
  );
}
