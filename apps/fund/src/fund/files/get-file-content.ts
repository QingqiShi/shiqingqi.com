import { gunzipSync } from "node:zlib";
import type { BlobStore } from "../blobs/types.ts";
import { contentSha256, fileContentPathname } from "./put-file-content.ts";

/** The content whose sha256 is `sha256`. Throws when its blob is missing or holds different content. */
export async function getFileContent(
  blobs: BlobStore,
  sha256: string,
): Promise<string> {
  const gzipped = await blobs.get(fileContentPathname(sha256));
  if (gzipped === null) {
    throw new Error(`The blob of the file content ${sha256} is missing.`);
  }
  const content = gunzipSync(gzipped).toString("utf8");
  if (contentSha256(content) !== sha256) {
    throw new Error(
      `The blob of the file content ${sha256} holds different content.`,
    );
  }
  return content;
}
