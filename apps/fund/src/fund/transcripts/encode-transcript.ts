import { randomUUID } from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib";
import { z } from "zod";
import {
  TRANSCRIPT_VERSION,
  transcriptEntry,
  type TranscriptEntry,
} from "../runner/transcript-entry.ts";

const blobSchema = z.object({
  v: z.literal(TRANSCRIPT_VERSION),
  entries: z.array(transcriptEntry),
});

/**
 * A new pathname for the entries of one agent session's lines `fromLine` up
 * to `toLine`, unique to each write: a blob is never written over, so a
 * reader that holds a row always finds the bytes the row was written with.
 */
export function transcriptPathname(
  meetingId: string,
  seat: string,
  agentSessionId: string,
  fromLine: number,
  toLine: number,
): string {
  return `transcripts/${meetingId}/${seat}/${agentSessionId}/${String(fromLine)}-${String(toLine)}-${randomUUID()}.json.gz`;
}

/** The entries as the blob keeps them: gzipped JSON, with the bytes of the JSON. */
export function encodeTranscript(entries: readonly TranscriptEntry[]): {
  gzipped: Uint8Array;
  bytes: number;
} {
  const json = Buffer.from(
    JSON.stringify({ v: TRANSCRIPT_VERSION, entries }),
    "utf8",
  );
  return { gzipped: gzipSync(json), bytes: json.byteLength };
}

export function decodeTranscript(gzipped: Uint8Array): TranscriptEntry[] {
  return blobSchema.parse(JSON.parse(gunzipSync(gzipped).toString("utf8")))
    .entries;
}

/** The entries of one agent session's parts, sorted by line, each line once: a part from a line that an earlier part reached counts only from there. */
export function joinParts(
  parts: readonly {
    fromLine: number;
    toLine: number;
    entries: readonly TranscriptEntry[];
  }[],
  from = 0,
): { entries: TranscriptEntry[]; toLine: number } {
  const entries: TranscriptEntry[] = [];
  let next = from;
  for (const part of parts.toSorted((a, b) => a.fromLine - b.fromLine)) {
    for (const entry of part.entries) {
      if (entry.line >= next) entries.push(entry);
    }
    next = Math.max(next, part.toLine);
  }
  return { entries, toLine: next };
}
