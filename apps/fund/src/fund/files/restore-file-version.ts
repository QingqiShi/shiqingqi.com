import type { FundDb } from "#src/db/types.ts";
import { PlatformError } from "../platform-error.ts";
import { addFileVersion } from "./add-file-version.ts";
import type { FileVersionInfo } from "./file-version-info.ts";
import { readFile } from "./read-file.ts";

/** The author of a version that the owner made on the site. */
export const OWNER_AUTHOR = "owner";

/**
 * The owner puts an earlier version of a file back: a new version with that
 * version's content. Nothing is removed, so the team's later versions stay
 * in the history. The folders of the runner take it at the next open.
 */
export async function restoreFileVersion(
  db: FundDb,
  { path, version }: { path: string; version: number },
): Promise<FileVersionInfo> {
  const wanted = await readFile(db, { path, version });
  if (wanted.deleted) {
    throw new PlatformError(
      409,
      "version_deleted",
      `Version ${String(version)} of ${path} deletes the file, so it has no content to put back.`,
    );
  }
  return addFileVersion(
    db,
    { path, reason: "", author: OWNER_AUTHOR, restoredFrom: version },
    (latest) => {
      if (latest && !latest.deleted && latest.content === wanted.content) {
        throw new PlatformError(
          409,
          "same_content",
          `${path} already has the content of version ${String(version)}.`,
        );
      }
      return { content: wanted.content, deleted: false };
    },
  );
}
