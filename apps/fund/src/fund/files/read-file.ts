import { and, desc, eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import type { BlobStore } from "../blobs/types.ts";
import { fileVersions } from "../fund-schema.ts";
import { ServerError } from "../server-error.ts";
import type { FileVersion } from "../types.ts";
import { checkFilePath } from "./check-file-path.ts";
import { noSuchFile } from "./file-version-info.ts";
import { getFileContent } from "./get-file-content.ts";

/** One version of a file without its content, the newest when `version` is left out. */
export async function findFileVersion(
  db: FundDb,
  { path, version }: { path: string; version?: number },
): Promise<Omit<FileVersion, "id">> {
  checkFilePath(path);
  const newest = async (where = eq(fileVersions.path, path)) =>
    (
      await db
        .select()
        .from(fileVersions)
        .where(where)
        .orderBy(desc(fileVersions.version))
        .limit(1)
    ).at(0);
  const latest = await newest();
  if (!latest) throw noSuchFile(path);
  const found =
    version === undefined || version === latest.version
      ? latest
      : await newest(
          and(eq(fileVersions.path, path), eq(fileVersions.version, version)),
        );
  if (!found) {
    throw new ServerError(
      404,
      "no_such_version",
      `${path} has versions 1 to ${String(latest.version)}, not ${String(version)}.`,
    );
  }
  if (version === undefined && found.deleted) {
    throw new ServerError(
      404,
      "file_deleted",
      `${path} was deleted in version ${String(found.version)}${found.author === null ? "" : ` by ${found.author}`}. Read version ${String(found.version - 1)} for its last content.`,
    );
  }
  const { id: _id, ...rest } = found;
  return rest;
}

/** One version of a file with its content, the newest when `version` is omitted. A version that deletes the file has empty content. */
export async function readFile(
  db: FundDb,
  blobs: BlobStore,
  args: { path: string; version?: number },
): Promise<Omit<FileVersion, "id"> & { content: string }> {
  const found = await findFileVersion(db, args);
  return {
    ...found,
    content:
      found.sha256 === null ? "" : await getFileContent(blobs, found.sha256),
  };
}
