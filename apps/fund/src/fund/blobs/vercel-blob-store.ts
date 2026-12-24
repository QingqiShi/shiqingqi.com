import {
  BlobNotFoundError,
  BlobPreconditionFailedError,
  del,
  get,
  head,
  list,
  put,
} from "@vercel/blob";
import { checkPathname } from "./check-pathname.ts";
import { sameEtag } from "./same-etag.ts";
import type { BlobStore, ListedBlob } from "./types.ts";

/** `get` can answer a weak etag (`W/"…"`), and `put` never matches its `ifMatch` to one. */
function strongEtag(etag: string): string {
  return etag.replace(/^W\//, "");
}

/** A `BlobStore` in a private Vercel Blob store, with its read-write token. */
export function vercelBlobStore(token: string): BlobStore {
  const options = {
    access: "private",
    token,
    addRandomSuffix: false,
    contentType: "application/octet-stream",
  } as const;
  const exists = async (pathname: string) => {
    try {
      await head(pathname, { token });
      return true;
    } catch (error) {
      if (error instanceof BlobNotFoundError) return false;
      throw error;
    }
  };
  return {
    async put(pathname, bytes) {
      await put(checkPathname(pathname), Buffer.from(bytes), {
        ...options,
        allowOverwrite: true,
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
    async create(pathname, bytes) {
      try {
        const { etag } = await put(
          checkPathname(pathname),
          Buffer.from(bytes),
          options,
        );
        return { etag };
      } catch (error) {
        // The SDK has no error class for a taken pathname, only a message, so this asks the store whether the blob is there.
        if (await exists(pathname)) return null;
        throw error;
      }
    },
    async replace(pathname, bytes, etag) {
      try {
        const written = await put(checkPathname(pathname), Buffer.from(bytes), {
          ...options,
          ifMatch: etag,
        });
        return { etag: written.etag };
      } catch (error) {
        if (error instanceof BlobPreconditionFailedError) return null;
        if (!(await exists(pathname))) return null;
        throw error;
      }
    },
    async read(pathname, ifNoneMatch) {
      const result = await get(checkPathname(pathname), {
        access: "private",
        token,
        useCache: false,
        ...(ifNoneMatch === undefined ? {} : { ifNoneMatch }),
      });
      if (result === null) return null;
      if (result.statusCode === 304) {
        return { bytes: null, etag: ifNoneMatch ?? "" };
      }
      if (
        ifNoneMatch !== undefined &&
        sameEtag(result.blob.etag, ifNoneMatch)
      ) {
        await result.stream.cancel();
        return { bytes: null, etag: strongEtag(result.blob.etag) };
      }
      return {
        bytes: new Uint8Array(await new Response(result.stream).arrayBuffer()),
        etag: strongEtag(result.blob.etag),
      };
    },
    async list(prefix) {
      if (!prefix.endsWith("/")) throw new Error("A prefix ends with /.");
      checkPathname(prefix.slice(0, -1));
      const listed: ListedBlob[] = [];
      let cursor: string | undefined;
      do {
        const page = await list({ prefix, token, cursor });
        listed.push(
          ...page.blobs.map(({ pathname, size, etag }) => ({
            pathname,
            size,
            etag,
          })),
        );
        cursor = page.hasMore ? page.cursor : undefined;
      } while (cursor !== undefined);
      return listed;
    },
  };
}
