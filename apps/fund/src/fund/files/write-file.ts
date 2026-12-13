import type { FundDb } from "#src/db/types.ts";
import type { BlobStore } from "../blobs/types.ts";
import { ServerError } from "../server-error.ts";
import { addFileVersion, type FileChange } from "./add-file-version.ts";
import type { FileVersionInfo } from "./file-version-info.ts";
import { putFileContent, type StoredContent } from "./put-file-content.ts";

/**
 * Adds a new version whose content `putFileContent` has stored. Every
 * version stays. The put runs first, outside the transaction. So a write
 * that is rolled back or denied leaves at most a blob that no version refers
 * to, and a later write of the same content reuses it.
 */
export async function writeStoredFile(
  db: FundDb,
  change: FileChange & StoredContent,
): Promise<FileVersionInfo> {
  return addFileVersion(db, change, (latest) => {
    if (
      latest &&
      !latest.deleted &&
      !latest.archived &&
      latest.sha256 === change.sha256
    ) {
      throw new ServerError(
        409,
        "same_content",
        `The content is the same as version ${String(latest.version)} of ${change.path}, so nothing was written.`,
      );
    }
    return { sha256: change.sha256, size: change.size, deleted: false };
  });
}

/** Writes a new version of a file. Every version stays. */
export async function writeFile(
  db: FundDb,
  blobs: BlobStore,
  { content, ...change }: FileChange & { content: string },
): Promise<FileVersionInfo> {
  return writeStoredFile(db, {
    ...change,
    ...(await putFileContent(db, blobs, content)),
  });
}
