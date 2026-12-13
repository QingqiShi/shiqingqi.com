import { fileVersions } from "../fund-schema.ts";
import { ServerError } from "../server-error.ts";
import type { FileVersion } from "../types.ts";

/** A version without its content. */
export type FileVersionInfo = Omit<
  FileVersion,
  "id" | "sha256" | "toldInTeamSessionId" | "archived"
>;

/** A version without its content, as the investor's pages list it. */
export type ListedFileVersion = FileVersionInfo & Pick<FileVersion, "archived">;

export const FILE_VERSION_INFO = {
  path: fileVersions.path,
  version: fileVersions.version,
  deleted: fileVersions.deleted,
  reason: fileVersions.reason,
  author: fileVersions.author,
  authorAmong: fileVersions.authorAmong,
  restoredFrom: fileVersions.restoredFrom,
  teamSessionId: fileVersions.teamSessionId,
  createdAt: fileVersions.createdAt,
  size: fileVersions.size,
  archived: fileVersions.archived,
};

export function noSuchFile(path: string): ServerError {
  return new ServerError(404, "no_such_file", `There is no file ${path}.`);
}
