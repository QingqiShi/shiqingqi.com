import path from "node:path";
import { DEV } from "esm-env";
import { localBlobStore } from "./local-blob-store.ts";
import type { BlobStore } from "./types.ts";
import { vercelBlobStore } from "./vercel-blob-store.ts";

/**
 * The fund's blob store: the private Vercel Blob store of
 * `FUND_BLOB_READ_WRITE_TOKEN`; else, on `next dev`, the folder
 * `.fund-blobs/`; else none.
 */
export function fundBlobStore(): BlobStore | null {
  const token = process.env.FUND_BLOB_READ_WRITE_TOKEN;
  if (token) return vercelBlobStore(token);
  return DEV
    ? localBlobStore(path.resolve(process.cwd(), ".fund-blobs"))
    : null;
}
