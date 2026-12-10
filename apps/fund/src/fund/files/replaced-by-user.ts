import { and, desc, eq, isNull } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { fileVersions } from "../fund-schema.ts";
import type { FileVersion } from "../types.ts";

/**
 * For a file that the user restored, the newest version that the team wrote.
 * The runner's team folders still hold this version. Undefined when the team
 * never wrote the file.
 */
export async function replacedByUser(
  db: Pick<FundDb, "select">,
  path: string,
): Promise<FileVersion | undefined> {
  return (
    await db
      .select()
      .from(fileVersions)
      .where(
        and(eq(fileVersions.path, path), isNull(fileVersions.restoredFrom)),
      )
      .orderBy(desc(fileVersions.version))
      .limit(1)
  ).at(0);
}
