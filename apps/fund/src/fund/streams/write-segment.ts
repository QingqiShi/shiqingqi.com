import { gunzipSync, gzipSync } from "node:zlib";
import { z } from "zod";
import type { BlobStore } from "../blobs/types.ts";
import { ServerError } from "../server-error.ts";
import {
  parseSegmentName,
  segmentName,
  segmentNameIn,
  segmentPathname,
  type IndexedSegment,
} from "./segment-name.ts";

/** A stored segment: its items with the version of their format. */
export interface SegmentBody<T> {
  v: number;
  sealed: boolean;
  fromLine: number;
  toLine: number;
  items: T[];
}

const envelope = z.object({
  v: z.number().int(),
  sealed: z.boolean(),
  fromLine: z.number().int().min(0),
  toLine: z.number().int().min(0),
  items: z.array(z.unknown()),
});

export function encodeSegment<T>(body: SegmentBody<T>): Uint8Array {
  return gzipSync(Buffer.from(JSON.stringify(body), "utf8"));
}

/** The segment's envelope, with its items not yet checked. */
export function decodeSegment(gzipped: Uint8Array): SegmentBody<unknown> {
  return envelope.parse(JSON.parse(gunzipSync(gzipped).toString("utf8")));
}

/** The segments of each stream in `prefix`, by the stream's folder name, each sorted by line. */
export async function listStreams(
  blobs: BlobStore,
  prefix: string,
): Promise<Map<string, IndexedSegment[]>> {
  const streams = new Map<string, IndexedSegment[]>();
  for (const blob of await blobs.list(prefix)) {
    const rest = blob.pathname.slice(prefix.length);
    const slash = rest.indexOf("/");
    if (slash === -1) continue;
    const stream = rest.slice(0, slash);
    const name = segmentNameIn(`${prefix}${stream}/`, blob.pathname);
    const parsed = name === null ? null : parseSegmentName(name);
    if (name === null || parsed === null) continue;
    streams.set(stream, [
      ...(streams.get(stream) ?? []),
      { name, ...parsed, size: blob.size },
    ]);
  }
  for (const segments of streams.values()) {
    segments.sort((a, b) => a.fromLine - b.fromLine);
  }
  return streams;
}

/** The segments of the stream in `folder`, sorted by line. */
export async function listSegments(
  blobs: BlobStore,
  folder: string,
): Promise<IndexedSegment[]> {
  const segments: IndexedSegment[] = [];
  for (const blob of await blobs.list(folder)) {
    const name = segmentNameIn(folder, blob.pathname);
    const parsed = name === null ? null : parseSegmentName(name);
    if (name !== null && parsed !== null) {
      segments.push({ name, ...parsed, size: blob.size });
    }
  }
  return segments.sort((a, b) => a.fromLine - b.fromLine);
}

/** A stored segment as a writer needs to know it to go on. */
export interface Tail {
  name: string;
  fromLine: number;
  toLine: number;
  sealed: boolean;
  etag: string;
}

export type SegmentAnswer =
  | { written: true; name: string; etag: string }
  | { written: false; tail: Tail | null };

export interface SegmentWrite<T> {
  /** The segment to replace; null to create one. */
  name: string | null;
  /** The etag that the writer last got for it; null to create it. */
  etag: string | null;
  fromLine: number;
  toLine: number;
  sealed: boolean;
  items: T[];
}

async function tailOf(
  blobs: BlobStore,
  folder: string,
  name: string,
): Promise<Tail | null> {
  const stored = await blobs.read(segmentPathname(folder, name));
  if (stored?.bytes == null) return null;
  const { fromLine, toLine, sealed } = decodeSegment(stored.bytes);
  return { name, fromLine, toLine, sealed, etag: stored.etag };
}

/**
 * Writes a segment of the stream in `folder`, never over newer content:
 * - with no name and no etag, it creates the segment, named after its first
 *   line and its first item's time (`firstAtOf`). A segment at line 0 is
 *   created only when the stream has no segment yet. With no items, it only
 *   answers the stream's last segment: a writer's first contact.
 * - with a name and an etag, it replaces that segment only while the etag
 *   still matches.
 * When it does not write, it answers the stored segment that is in the way,
 * so that the writer can go on from there.
 */
export async function writeSegment<T>(
  blobs: BlobStore,
  folder: string,
  version: number,
  write: SegmentWrite<T>,
  firstAtOf: (items: readonly T[]) => number,
): Promise<SegmentAnswer> {
  const { name, etag, fromLine, toLine, sealed, items } = write;
  const invalid = (message: string) =>
    new ServerError(400, "invalid_input", `The input is not valid: ${message}`);
  if ((name === null) !== (etag === null)) {
    throw invalid("name and etag are either both null or both given.");
  }
  if (toLine < fromLine) throw invalid("toLine must not be before fromLine.");
  const bytes = () =>
    encodeSegment({ v: version, sealed, fromLine, toLine, items });
  if (name === null) {
    if (fromLine === 0) {
      const last = (await listSegments(blobs, folder)).at(-1);
      if (last !== undefined) {
        return { written: false, tail: await tailOf(blobs, folder, last.name) };
      }
    }
    if (items.length === 0) {
      if (fromLine === 0) return { written: false, tail: null };
      throw invalid("a segment has at least one item.");
    }
    const created = segmentName(fromLine, firstAtOf(items));
    const stored = await blobs.create(
      segmentPathname(folder, created),
      bytes(),
    );
    return stored === null
      ? { written: false, tail: await tailOf(blobs, folder, created) }
      : { written: true, name: created, etag: stored.etag };
  }
  if (parseSegmentName(name)?.fromLine !== fromLine) {
    throw invalid("the segment's name must start at fromLine.");
  }
  if (items.length === 0) throw invalid("a segment has at least one item.");
  const stored = await blobs.replace(
    segmentPathname(folder, name),
    bytes(),
    etag ?? "",
  );
  return stored === null
    ? { written: false, tail: await tailOf(blobs, folder, name) }
    : { written: true, name, etag: stored.etag };
}
