import { desc, sql } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { fileVersions } from "../fund-schema.ts";
import {
  FILE_VERSION_INFO,
  type ListedFileVersion,
} from "./file-version-info.ts";

/** The newest version of each file whose path starts with `prefix`, without deleted files. */
export async function listFiles(
  db: FundDb,
  { prefix }: { prefix?: string } = {},
): Promise<ListedFileVersion[]> {
  const latest = await db
    .selectDistinctOn([fileVersions.path], FILE_VERSION_INFO)
    .from(fileVersions)
    .where(
      prefix ? sql`starts_with(${fileVersions.path}, ${prefix})` : undefined,
    )
    .orderBy(fileVersions.path, desc(fileVersions.version));
  return latest.filter((file) => !file.deleted);
}
