import { desc, eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { fileVersions } from "../fund-schema.ts";
import { PlatformError } from "../platform-error.ts";
import type { FileVersion } from "../types.ts";
import { checkFilePath } from "./check-file-path.ts";
import { noSuchFile } from "./file-version-info.ts";

async function versionsOf(db: FundDb, path: string): Promise<FileVersion[]> {
  return db
    .select()
    .from(fileVersions)
    .where(eq(fileVersions.path, path))
    .orderBy(desc(fileVersions.version));
}

/** One version of a file, the newest when `version` is left out. */
export async function readFile(
  db: FundDb,
  { path, version }: { path: string; version?: number },
): Promise<Omit<FileVersion, "id">> {
  checkFilePath(path);
  const versions = await versionsOf(db, path);
  const latest = versions.at(0);
  if (!latest) throw noSuchFile(path);
  const found =
    version === undefined
      ? latest
      : versions.find((row) => row.version === version);
  if (!found) {
    throw new PlatformError(
      404,
      "no_such_version",
      `${path} has versions 1 to ${String(latest.version)}, not ${String(version)}.`,
    );
  }
  if (version === undefined && found.deleted) {
    throw new PlatformError(
      404,
      "file_deleted",
      `${path} was deleted in version ${String(found.version)}${found.author === null ? "" : ` by ${found.author}`}. Read version ${String(found.version - 1)} for its last content.`,
    );
  }
  const { id: _id, ...rest } = found;
  return rest;
}
