import type { FundDb } from "#src/db/types.ts";
import { ServerError } from "../server-error.ts";
import { addFileVersion } from "./add-file-version.ts";
import type { FileVersionInfo } from "./file-version-info.ts";
import { findFileVersion } from "./read-file.ts";

/** The author of a version that the user made on the site. */
export const USER_AUTHOR = "owner";

/**
 * The user restores an earlier version of a file. This adds a new version
 * with the content of the earlier one. No version is removed, so the team's
 * later versions stay in the history. The runner's team folders take the
 * restore at the start of the next team session (`openTeamSession`).
 */
export async function restoreFileVersion(
  db: FundDb,
  { path, version }: { path: string; version: number },
): Promise<FileVersionInfo> {
  const { sha256, size } = await findFileVersion(db, { path, version });
  if (sha256 === null) {
    throw new ServerError(
      409,
      "version_deleted",
      `Version ${String(version)} of ${path} deletes the file, so it has no content to put back.`,
    );
  }
  return addFileVersion(
    db,
    { path, reason: "", author: USER_AUTHOR, restoredFrom: version },
    (latest) => {
      if (latest && !latest.deleted && latest.sha256 === sha256) {
        throw new ServerError(
          409,
          "same_content",
          `${path} already has the content of version ${String(version)}.`,
        );
      }
      return { sha256, size, deleted: false };
    },
  );
}
