import { and, desc, eq, isNull } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { fileVersions } from "../fund-schema.ts";
import type { FileVersion } from "../types.ts";

/**
 * The team's newest version of a file that the owner set back: the one that
 * the folders of the runner still hold. Undefined when the team never wrote
 * the file.
 */
export async function replacedByOwner(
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
