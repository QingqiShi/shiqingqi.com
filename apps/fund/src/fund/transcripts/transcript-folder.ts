import { z } from "zod";
import {
  TRANSCRIPT_VERSION,
  TRANSCRIPT_VERSION_WITHOUT_MODEL,
  transcriptEntry,
} from "../runner/transcript-entry.ts";

const segmentItemsSchema = z.object({
  v: z.literal([TRANSCRIPT_VERSION, TRANSCRIPT_VERSION_WITHOUT_MODEL]),
  items: z.array(transcriptEntry),
});

/** The folder of an agent session's transcript stream: a segmented stream (`streams/segment-name.ts`) of its entries, one stream line per line of the agent session's transcript file. `agent` is an agent of the team, or a sub-agent by its id. */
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
