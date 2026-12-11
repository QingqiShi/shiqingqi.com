import { z } from "zod";
import {
  TRANSCRIPT_VERSION,
  transcriptEntry,
} from "../runner/transcript-entry.ts";

const segmentItemsSchema = z.object({
  v: z.literal(TRANSCRIPT_VERSION),
  items: z.array(transcriptEntry),
});

/** The folder of an agent session's transcript stream: a segmented stream (`streams/segment-name.ts`) of its entries, one stream line per line of the agent session's transcript file. */
export function transcriptFolder(
  teamSessionId: string,
  agent: string,
  agentSessionId: string,
): string {
  return `transcripts/${teamSessionId}/${agent}/${agentSessionId}/`;
}

/** The entries of a transcript segment. */
export function transcriptItems(body: { v: number; items: unknown[] }) {
  return segmentItemsSchema.parse(body).items;
}
