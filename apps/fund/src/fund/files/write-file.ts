import type { FundDb } from "#src/db/types.ts";
import { PlatformError } from "../platform-error.ts";
import { addFileVersion, type FileChange } from "./add-file-version.ts";
import type { FileVersionInfo } from "./file-version-info.ts";

/** Writes a new version of a file. Every version stays. */
export async function writeFile(
  db: FundDb,
  change: FileChange & { content: string },
): Promise<FileVersionInfo> {
  return addFileVersion(db, change, (latest) => {
    if (latest && !latest.deleted && latest.content === change.content) {
      throw new PlatformError(
        409,
        "same_content",
        `The content is the same as version ${String(latest.version)} of ${change.path}, so nothing was written.`,
      );
    }
    return { content: change.content, deleted: false };
  });
}
