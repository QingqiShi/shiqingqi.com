import type { FundDb } from "#src/db/types.ts";
import { ServerError } from "../server-error.ts";
import { addFileVersion, type FileChange } from "./add-file-version.ts";
import { noSuchFile, type FileVersionInfo } from "./file-version-info.ts";

/** Deletes a file: a new version marks it deleted, and the older versions stay readable. */
export async function deleteFile(
  db: FundDb,
  change: FileChange,
): Promise<FileVersionInfo> {
  return addFileVersion(db, change, (latest) => {
    if (!latest || latest.archived) throw noSuchFile(change.path);
    if (latest.deleted) {
      throw new ServerError(
        409,
        "file_deleted",
        `${change.path} is already deleted (version ${String(latest.version)}).`,
      );
    }
    return { sha256: null, size: 0, deleted: true };
  });
}
