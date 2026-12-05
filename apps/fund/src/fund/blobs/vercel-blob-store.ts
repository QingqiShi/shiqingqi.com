import { del, get, put } from "@vercel/blob";
import { checkPathname } from "./check-pathname.ts";
import type { BlobStore } from "./types.ts";

/** A `BlobStore` in a private Vercel Blob store, with its read-write token. */
export function vercelBlobStore(token: string): BlobStore {
  return {
    async put(pathname, bytes) {
      await put(checkPathname(pathname), Buffer.from(bytes), {
        access: "private",
        token,
        allowOverwrite: true,
        addRandomSuffix: false,
        contentType: "application/octet-stream",
      });
    },
    async get(pathname) {
      const result = await get(checkPathname(pathname), {
        access: "private",
        token,
        useCache: false,
      });
      if (result?.statusCode !== 200) return null;
      return new Uint8Array(await new Response(result.stream).arrayBuffer());
    },
    async delete(pathnames) {
      if (pathnames.length === 0) return;
      await del(pathnames.map(checkPathname), { token });
    },
  };
}
