import { desc, eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { fileVersions } from "../fund-schema.ts";
import { checkFilePath } from "./check-file-path.ts";
import {
  FILE_VERSION_INFO,
  noSuchFile,
  type ListedFileVersion,
} from "./file-version-info.ts";

/** Every version of a file, newest first, without the content. */
export async function fileHistory(
  db: FundDb,
  { path }: { path: string },
): Promise<ListedFileVersion[]> {
  checkFilePath(path);
  const rows = await db
    .select(FILE_VERSION_INFO)
    .from(fileVersions)
    .where(eq(fileVersions.path, path))
    .orderBy(desc(fileVersions.version));
  if (rows.length === 0) throw noSuchFile(path);
  return rows;
}
