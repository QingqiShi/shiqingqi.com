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
  teamSessionId: string,
  agent: string,
  agentSessionId: string,
  fromLine: number,
  toLine: number,
): string {
  return `transcripts/${teamSessionId}/${agent}/${agentSessionId}/${String(fromLine)}-${String(toLine)}-${randomUUID()}.json.gz`;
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

/** A blob of the first version, whose addressed parts named the sender `seat` and a private message `message`. */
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
