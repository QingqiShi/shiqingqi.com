import path from "node:path";
import { DEV } from "esm-env";
import { localBlobStore } from "./local-blob-store.ts";
import type { BlobStore } from "./types.ts";
import { vercelBlobStore } from "./vercel-blob-store.ts";

/**
 * The fund's blob store, chosen in this order:
 * 1. the folder `FUND_LOCAL_BLOB_DIR`, on the local database of `pnpm dev`
 *    (that database's migrations moved its file contents there);
 * 2. the private Vercel Blob store of `FUND_BLOB_READ_WRITE_TOKEN`;
 * 3. on `next dev`, the folder `.fund-blobs/`;
 * 4. otherwise none (null).
 */
export function fundBlobStore(): BlobStore | null {
  const localDir = process.env.FUND_LOCAL_BLOB_DIR;
  if (localDir) return localBlobStore(localDir);
  const token = process.env.FUND_BLOB_READ_WRITE_TOKEN;
  if (token) return vercelBlobStore(token);
  return DEV
    ? localBlobStore(path.resolve(process.cwd(), ".fund-blobs"))
    : null;
}
