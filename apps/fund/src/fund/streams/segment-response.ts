import type { BlobStore } from "../blobs/types.ts";
import { decodeSegment, type SegmentBody } from "./write-segment.ts";

/**
 * The answer of a segment endpoint: the segment's items from the line
 * `after` on, read past any cache. A sealed segment read whole never
 * changes, so the browser keeps it for good. Any other answer carries the
 * blob's etag, and a request whose `If-None-Match` still matches gets 304
 * without the blob being downloaded. `Fund-Now` is the server's clock, for
 * how long the stream has been quiet.
 */
export async function segmentResponse<T>(
  request: Request,
  blobs: BlobStore,
  pathname: string,
  {
    after,
    parse,
    lineOf,
  }: {
    after: number;
    /** The segment's items in today's format, from a stored segment of any version. */
    parse: (body: SegmentBody<unknown>) => T[];
    /** The line of an item, from its place in the segment. */
    lineOf: (item: T, index: number, fromLine: number) => number;
  },
): Promise<Response> {
  // The store answers 304 only to a strong etag, and a proxy may have made it weak.
  const ifNoneMatch =
    request.headers.get("If-None-Match")?.replace(/^W\//, "") ?? undefined;
  const stored = await blobs.read(pathname, ifNoneMatch);
  const headers = new Headers({ "Fund-Now": String(Date.now()) });
  if (stored === null) {
    headers.set("Cache-Control", "no-store");
    return Response.json({ error: "not_found" }, { status: 404, headers });
  }
  headers.set("ETag", stored.etag === "" ? (ifNoneMatch ?? "") : stored.etag);
  if (stored.bytes === null) {
    headers.set("Cache-Control", "private, no-cache");
    return new Response(null, { status: 304, headers });
  }
  const body = decodeSegment(stored.bytes);
  const items = parse(body).filter(
    (item, index) => lineOf(item, index, body.fromLine) >= after,
  );
  headers.set(
    "Cache-Control",
    body.sealed && after === 0
      ? "private, max-age=31536000, immutable"
      : "private, no-cache",
  );
  return Response.json(
    {
      sealed: body.sealed,
      fromLine: body.fromLine,
      toLine: body.toLine,
      items,
    },
    { headers },
  );
}
