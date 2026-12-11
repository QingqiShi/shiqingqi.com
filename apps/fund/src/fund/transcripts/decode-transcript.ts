import { gunzipSync } from "node:zlib";
import { z } from "zod";
import {
  TRANSCRIPT_VERSION,
  transcriptEntry,
  type TranscriptEntry,
} from "../runner/transcript-entry.ts";

/** A blob of this version, or of the second, whose entries had no `midTurn`. */
const blobSchema = z.object({
  v: z.union([z.literal(2), z.literal(TRANSCRIPT_VERSION)]),
  entries: z.array(transcriptEntry),
});

/** The folder of an agent session's transcript stream: a segmented stream (`streams/segment-name.ts`) of its entries, one stream line per line of the agent session's transcript file. */
export function transcriptFolder(
  teamSessionId: string,
  agent: string,
  agentSessionId: string,
): string {
  return `transcripts/${teamSessionId}/${agent}/${agentSessionId}/`;
}

/** The entries of a transcript segment of this version or of the second. */
export function transcriptItems(body: { v: number; items: unknown[] }) {
  return blobSchema.parse({ v: body.v, entries: body.items }).entries;
}

/** A blob of the first version. In it, an addressed part named the sender `seat`, and a private message had the kind `message`. */
const firstBlobSchema = z.object({
  v: z.literal(1),
  entries: z.array(z.record(z.string(), z.unknown())),
});

function partOfFirstVersion(part: unknown): unknown {
  if (typeof part !== "object" || part === null || !("seat" in part)) {
    return part;
  }
  const { seat, ...rest }: Record<string, unknown> = part;
  return {
    ...rest,
    kind: rest.kind === "message" ? "private_message" : rest.kind,
    agent: seat,
  };
}

/** The entries of a blob that the server stored before transcripts were segmented streams, of any version. */
export function decodeTranscript(gzipped: Uint8Array): TranscriptEntry[] {
  const json: unknown = JSON.parse(gunzipSync(gzipped).toString("utf8"));
  const first = firstBlobSchema.safeParse(json);
  if (!first.success) return blobSchema.parse(json).entries;
  return z
    .array(transcriptEntry)
    .parse(
      first.data.entries.map((entry) =>
        Array.isArray(entry.parts)
          ? { ...entry, parts: entry.parts.map(partOfFirstVersion) }
          : entry,
      ),
    );
}
