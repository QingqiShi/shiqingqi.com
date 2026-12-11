import type { BlobStore } from "../blobs/types.ts";
import {
  TRANSCRIPT_VERSION,
  type TranscriptEntry,
} from "../runner/transcript-entry.ts";
import {
  SEGMENT_BYTES,
  segmentName,
  segmentNameIn,
  segmentPathname,
} from "../streams/segment-name.ts";
import { encodeSegment } from "../streams/write-segment.ts";
import { decodeTranscript, transcriptFolder } from "./decode-transcript.ts";

/** The name of a blob that the server wrote before transcripts were segmented streams: the lines `from` up to `to`, and a random id. */
const OLD_NAME = /^(\d+)-(\d+)-[0-9a-f-]{36}\.json\.gz$/;
const MARKERS = "conversions/transcripts/";
const TRIES = 3;
const READS_AT_ONCE = 16;

interface OldBlob {
  pathname: string;
  fromLine: number;
  toLine: number;
}

export interface Converted {
  agentSession: string;
  oldLines: number;
  oldEntries: number;
  segments: number;
  newLines: number;
  newEntries: number;
  /** True when the agent session already had segments that a runner wrote, so nothing was written for it. */
  skipped?: boolean;
}

class MissingBlob extends Error {}

/** The old blobs of each agent session under `transcripts/<teamSessionId>/`, keyed by `<agent>/<agentSessionId>`, and the names of the segments that each already has. */
async function oldBlobsOf(blobs: BlobStore, teamSessionId: string) {
  const prefix = `transcripts/${teamSessionId}/`;
  const sessions = new Map<string, OldBlob[]>();
  const segmentsOf = new Map<string, Set<string>>();
  for (const blob of await blobs.list(prefix)) {
    const parts = blob.pathname.slice(prefix.length).split("/");
    if (parts.length !== 3) continue;
    const [agent, agentSessionId, file] = parts;
    const key = `${agent}/${agentSessionId}`;
    const folder = transcriptFolder(teamSessionId, agent, agentSessionId);
    const segment = segmentNameIn(folder, blob.pathname);
    if (segment !== null) {
      segmentsOf.set(key, (segmentsOf.get(key) ?? new Set()).add(segment));
    }
    const match = OLD_NAME.exec(file);
    if (match === null) continue;
    sessions.set(key, [
      ...(sessions.get(key) ?? []),
      {
        pathname: blob.pathname,
        fromLine: Number(match[1]),
        toLine: Number(match[2]),
      },
    ]);
  }
  return { sessions, segmentsOf };
}

async function readAll(
  blobs: BlobStore,
  old: readonly OldBlob[],
): Promise<{ blob: OldBlob; entries: TranscriptEntry[] }[]> {
  const read: { blob: OldBlob; entries: TranscriptEntry[] }[] = [];
  for (let start = 0; start < old.length; start += READS_AT_ONCE) {
    const batch = old.slice(start, start + READS_AT_ONCE);
    const bytes = await Promise.all(
      batch.map((blob) => blobs.get(blob.pathname)),
    );
    batch.forEach((blob, index) => {
      const gzipped = bytes[index];
      if (gzipped === null) throw new MissingBlob(blob.pathname);
      read.push({ blob, entries: decodeTranscript(gzipped) });
    });
  }
  return read;
}

/** The entries of the old blobs, each line once, in line order, and the line after the last line any blob covers. */
function merge(read: { blob: OldBlob; entries: TranscriptEntry[] }[]): {
  entries: TranscriptEntry[];
  toLine: number;
} {
  const entries: TranscriptEntry[] = [];
  let next = 0;
  const sorted = read.toSorted(
    (a, b) =>
      a.blob.fromLine - b.blob.fromLine || b.blob.toLine - a.blob.toLine,
  );
  for (const { blob, entries: blobEntries } of sorted) {
    if (blob.toLine <= next) continue;
    entries.push(...blobEntries.filter((entry) => entry.line >= next));
    next = blob.toLine;
  }
  return { entries, toLine: next };
}

/** Cuts the entries into sealed segments of about `SEGMENT_BYTES`, never splitting a line. */
function cut(
  entries: readonly TranscriptEntry[],
  toLine: number,
): { fromLine: number; toLine: number; items: TranscriptEntry[] }[] {
  const segments: {
    fromLine: number;
    toLine: number;
    items: TranscriptEntry[];
  }[] = [];
  let items: TranscriptEntry[] = [];
  let bytes = 0;
  let fromLine = 0;
  entries.forEach((entry, index) => {
    const size = Buffer.byteLength(JSON.stringify(entry)) + 1;
    const newLine = index === 0 || entries[index - 1].line !== entry.line;
    if (newLine && items.length > 0 && bytes + size > SEGMENT_BYTES) {
      segments.push({ fromLine, toLine: entry.line, items });
      fromLine = entry.line;
      items = [];
      bytes = 0;
    }
    items.push(entry);
    bytes += size;
  });
  if (items.length > 0) segments.push({ fromLine, toLine, items });
  return segments;
}

function distinctLines(entries: readonly TranscriptEntry[]): number {
  return new Set(entries.map((entry) => entry.line)).size;
}

/** The entries of the old blobs, counting each line's entries once: from the blob that holds the most of them. */
function oldEntryCount(
  read: readonly { entries: readonly TranscriptEntry[] }[],
): number {
  const most = new Map<number, number>();
  for (const { entries } of read) {
    const counts = new Map<number, number>();
    for (const { line } of entries)
      counts.set(line, (counts.get(line) ?? 0) + 1);
    for (const [line, count] of counts) {
      most.set(line, Math.max(most.get(line) ?? 0, count));
    }
  }
  return [...most.values()].reduce((sum, count) => sum + count, 0);
}

/**
 * Turns the transcript blobs that the server stored before transcripts were
 * segmented streams into sealed segments, once per team session. It reads
 * every old blob in the store, not only those that `transcript_chunks`
 * names, so that a part joined on a preview deployment is kept too. Each
 * line is kept once. It writes nothing but new blobs, each only when its
 * pathname is free, and a marker per team session once all its segments
 * exist; it changes and deletes nothing. With `write` false it only reads
 * and reports what it would write. It leaves out the team sessions in
 * `open`, because a runner process on older code may still be storing their
 * transcripts the old way; a later run converts them.
 *
 * A blob that is listed but missing when read means a reader on older code
 * is joining parts right now, so it lists again. A team session that still
 * misses one, or fails in any other way, is logged and left unmarked for a
 * later run, and the others go on. The conversion fails only when the store
 * cannot be listed, so a bad team session never fails a build.
 */
export async function convertOldTranscripts(
  blobs: BlobStore,
  {
    write,
    log,
    open = new Set(),
  }: {
    write: boolean;
    log: (line: string) => void;
    open?: ReadonlySet<string>;
  },
): Promise<Converted[]> {
  const marked = new Set(
    (await blobs.list(MARKERS)).map((blob) =>
      blob.pathname.slice(MARKERS.length),
    ),
  );
  const teamSessions = new Set(
    (await blobs.list("transcripts/"))
      .map((blob) => blob.pathname.split("/")[1])
      .filter((id) => !marked.has(id) && !open.has(id)),
  );
  const done: Converted[] = [];
  for (const teamSessionId of teamSessions) {
    try {
      const reports = await withRetries(
        () => convertTeamSession(blobs, teamSessionId, write, log),
        { write, log },
      );
      done.push(...reports);
      // An agent session skipped because a runner wrote its segments stays so, so the team session is done too.
      if (write) {
        await blobs.create(`${MARKERS}${teamSessionId}`, new Uint8Array([1]));
      }
    } catch (error) {
      log(
        `${teamSessionId}: FAILED, so it is left for a later run: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
  return done;
}

/** Runs `convert` again when a listed blob was gone. Without `write`, a team session that still misses one is only logged. */
async function withRetries(
  convert: () => Promise<Converted[]>,
  { write, log }: { write: boolean; log: (line: string) => void },
): Promise<Converted[]> {
  for (let tries = 1; ; tries++) {
    try {
      return await convert();
    } catch (error) {
      if (!(error instanceof MissingBlob)) throw error;
      if (tries >= TRIES) {
        if (write) throw error;
        log(`A listed blob is gone: ${error.message}`);
        return [];
      }
      log(
        `A listed blob is gone, so the listing is read again: ${error.message}`,
      );
    }
  }
}

async function convertTeamSession(
  blobs: BlobStore,
  teamSessionId: string,
  write: boolean,
  log: (line: string) => void,
): Promise<Converted[]> {
  const { sessions, segmentsOf } = await oldBlobsOf(blobs, teamSessionId);
  const converted: Converted[] = [];
  for (const [key, old] of sessions) {
    const [agent, agentSessionId] = key.split("/");
    const read = await readAll(blobs, old);
    const { entries, toLine } = merge(read);
    const segments = cut(entries, toLine);
    const report: Converted = {
      agentSession: `${teamSessionId}/${key}`,
      oldLines: distinctLines(read.flatMap((blob) => blob.entries)),
      oldEntries: oldEntryCount(read),
      segments: segments.length,
      newLines: distinctLines(segments.flatMap((segment) => segment.items)),
      newEntries: segments.reduce(
        (sum, segment) => sum + segment.items.length,
        0,
      ),
    };
    const named = segments.map((segment) => ({
      ...segment,
      name: segmentName(segment.fromLine, Date.parse(segment.items[0].at)),
    }));
    const planned = new Set(named.map(({ name }) => name));
    // Segments that this conversion did not plan were written by a runner, so the agent session is left as it is.
    report.skipped = [...(segmentsOf.get(key) ?? [])].some(
      (name) => !planned.has(name),
    );
    converted.push(report);
    log(
      `${report.agentSession}: ${String(old.length)} old blobs, ${String(report.oldLines)} lines, ${String(report.oldEntries)} entries → ${String(report.segments)} segments, ${String(report.newLines)} lines, ${String(report.newEntries)} entries${report.skipped ? "; SKIPPED: it has segments that a runner wrote" : ""}`,
    );
    if (!write || report.skipped) continue;
    const folder = transcriptFolder(teamSessionId, agent, agentSessionId);
    for (const { name, ...segment } of named) {
      await blobs.create(
        segmentPathname(folder, name),
        encodeSegment({
          v: TRANSCRIPT_VERSION,
          sealed: true,
          ...segment,
        }),
      );
    }
  }
  return converted;
}
