import path from "node:path";

/** The folder of the blob store of `pnpm dev`: `fundBlobStore` uses it on `next dev`, which runs in the app's folder. */
export const LOCAL_BLOB_DIR = path.resolve(
  import.meta.dirname,
  "../../../.fund-blobs",
);
