import { z } from "zod";

/**
 * A segmented stream is a folder of segment blobs. Each segment holds the
 * items of the lines `fromLine` up to `toLine` of the stream, and each line
 * is in exactly one segment. Only the stream's last segment changes: its
 * writer replaces it with its whole content until it is full, then writes
 * it once more with `sealed: true` and starts the next segment where it
 * ends. Nothing is ever deleted.
 */

/** About the most bytes of item JSON that a segment holds. A line is never split, so a segment of one big line can hold more. */
export const SEGMENT_BYTES = 256_000;

const NAME = /^s-(\d{9,10})-(\d{1,15})$/;
const FILE_SUFFIX = ".json.gz";

/** A segment's name: its first line, zero-padded so that names sort, and the epoch milliseconds of its first item. */
export function segmentName(fromLine: number, firstAt: number): string {
  return `s-${String(fromLine).padStart(9, "0")}-${String(firstAt)}`;
}

export const segmentNameSchema = z.string().regex(NAME);

export function parseSegmentName(
  name: string,
): { fromLine: number; firstAt: number } | null {
  const match = NAME.exec(name);
  return match === null
    ? null
    : { fromLine: Number(match[1]), firstAt: Number(match[2]) };
}

export function segmentPathname(folder: string, name: string): string {
  return `${folder}${name}${FILE_SUFFIX}`;
}

/** The segment name of a pathname in `folder`; null for any other blob. */
export function segmentNameIn(folder: string, pathname: string): string | null {
  if (!pathname.startsWith(folder) || !pathname.endsWith(FILE_SUFFIX)) {
    return null;
  }
  const name = pathname.slice(folder.length, -FILE_SUFFIX.length);
  return parseSegmentName(name) === null ? null : name;
}

/** A segment as a stream's index lists it. */
export interface IndexedSegment {
  name: string;
  fromLine: number;
  /** Epoch milliseconds of its first item. */
  firstAt: number;
  /** Its gzipped size in bytes. */
  size: number;
}

/** What the segment endpoint answers: the segment's items at or after the line `after` that the request gave. */
export interface SegmentPage<T> {
  sealed: boolean;
  fromLine: number;
  toLine: number;
  items: T[];
}

export function segmentPageSchema<T extends z.ZodType>(item: T) {
  return z.object({
    sealed: z.boolean(),
    fromLine: z.number().int().min(0),
    toLine: z.number().int().min(0),
    items: z.array(item),
  });
}
