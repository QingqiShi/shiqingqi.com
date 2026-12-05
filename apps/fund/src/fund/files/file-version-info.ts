import { fileVersions } from "../fund-schema.ts";
import { PlatformError } from "../platform-error.ts";
import type { FileVersion } from "../types.ts";

/** A version without its content. */
export type FileVersionInfo = Omit<
  FileVersion,
  "id" | "sha256" | "toldInMeetingId"
>;

export const FILE_VERSION_INFO = {
  path: fileVersions.path,
  version: fileVersions.version,
  deleted: fileVersions.deleted,
  reason: fileVersions.reason,
  author: fileVersions.author,
  authorAmong: fileVersions.authorAmong,
  restoredFrom: fileVersions.restoredFrom,
  meetingId: fileVersions.meetingId,
  createdAt: fileVersions.createdAt,
  size: fileVersions.size,
};

export function noSuchFile(path: string): PlatformError {
  return new PlatformError(404, "no_such_file", `There is no file ${path}.`);
}
