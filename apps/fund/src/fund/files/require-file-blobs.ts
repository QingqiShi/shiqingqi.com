import type { BlobStore } from "../blobs/types.ts";
import { PlatformError } from "../platform-error.ts";

/** The fund's blob store, or a 503 when the server has none: the team's files keep their content there. */
export function requireFileBlobs(blobs: BlobStore | null): BlobStore {
  if (blobs === null) {
    throw new PlatformError(
      503,
      "not_configured",
      "This server has no store for the content of the team's files.",
    );
  }
  return blobs;
}
