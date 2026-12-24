import { expect, it, vi } from "vitest";
import { vercelBlobStore } from "#src/fund/blobs/vercel-blob-store.ts";
import {
  decodeSegment,
  writeSegment,
} from "#src/fund/streams/write-segment.ts";
import { SegmentWriter } from "./segment-writer.ts";

/** A Vercel Blob store as it behaves: `get` answers weak etags, and `put` takes only strong ones. */
const remote = vi.hoisted(() => ({
  blobs: new Map<string, { bytes: Buffer; etag: string }>(),
  writes: 0,
}));

vi.mock("@vercel/blob", () => {
  class BlobNotFoundError extends Error {}
  class BlobPreconditionFailedError extends Error {}
  return {
    BlobNotFoundError,
    BlobPreconditionFailedError,
    put: (pathname: string, bytes: Buffer, options: { ifMatch?: string }) => {
      const current = remote.blobs.get(pathname);
      if (current?.etag !== options.ifMatch) {
        return Promise.reject(new BlobPreconditionFailedError());
      }
      const etag = `"${String(++remote.writes)}"`;
      remote.blobs.set(pathname, { bytes, etag });
      return Promise.resolve({ etag });
    },
    get: (pathname: string) => {
      const blob = remote.blobs.get(pathname);
      return Promise.resolve(
        blob === undefined
          ? null
          : {
              statusCode: 200,
              stream: new Response(new Uint8Array(blob.bytes)).body,
              blob: { etag: `W/${blob.etag}` },
            },
      );
    },
    head: (pathname: string) =>
      remote.blobs.has(pathname)
        ? Promise.resolve({})
        : Promise.reject(new BlobNotFoundError()),
    list: () =>
      Promise.resolve({
        blobs: [...remote.blobs].map(([pathname, { bytes, etag }]) => ({
          pathname,
          size: bytes.length,
          etag,
        })),
        hasMore: false,
      }),
  };
});

it("lets a stream go on after the answer to one of its writes was lost", async () => {
  const blobs = vercelBlobStore("token");
  let loseAnswer = false;
  const writer = new SegmentWriter<string>({
    send: async (segment) => {
      const body = await writeSegment(blobs, "stream/", 1, segment, () => 1);
      if (loseAnswer) throw new Error("The answer was lost.");
      return { ok: true, body };
    },
    sizeOf: (item) => item.length,
    denied: () => {},
  });
  writer.start(0);
  writer.add(1, ["a"]);
  expect(await writer.flush()).toBe("done");
  loseAnswer = true;
  writer.add(2, ["b"]);
  expect(await writer.flush()).toBe("later");
  loseAnswer = false;
  writer.add(3, ["c"]);
  expect(await writer.flush()).toBe("done");

  const [stored] = remote.blobs.values();
  expect(decodeSegment(new Uint8Array(stored.bytes)).items).toEqual([
    "a",
    "b",
    "c",
  ]);
});
