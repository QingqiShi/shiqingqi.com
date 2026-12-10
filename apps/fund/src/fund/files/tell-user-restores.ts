import { and, desc, eq, isNotNull, isNull } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { fileVersions } from "../fund-schema.ts";
import { privateOwner } from "./check-file-path.ts";
import { replacedByUser } from "./replaced-by-user.ts";

/** A file that the user restored to an earlier version, and the agent whose version the restore replaced. */
export interface RestoredFile {
  path: string;
  /** The agent whose own folder holds the file; otherwise the author of the replaced version. null when the runner did not see who that was. */
  agent: string | null;
}

/**
 * Marks each restore that the team has not been told of as told in
 * `teamSessionId`, and returns the restored files. A restore is told once.
 * When the same team session resumes, it is told again as a reminder. A file
 * that the team changed after the restore is left out.
 */
export async function tellUserRestores(
  tx: Pick<FundDb, "select" | "selectDistinctOn" | "update">,
  teamSessionId: string,
): Promise<RestoredFile[]> {
  await tx
    .update(fileVersions)
    .set({ toldInTeamSessionId: teamSessionId })
    .where(
      and(
        isNotNull(fileVersions.restoredFrom),
        isNull(fileVersions.toldInTeamSessionId),
      ),
    );
  const told = await tx
    .selectDistinctOn([fileVersions.path], {
      path: fileVersions.path,
      version: fileVersions.version,
    })
    .from(fileVersions)
    .where(eq(fileVersions.toldInTeamSessionId, teamSessionId))
    .orderBy(fileVersions.path, desc(fileVersions.version));
  const restored: RestoredFile[] = [];
  for (const { path, version } of told) {
    const newest = (
      await tx
        .select({ version: fileVersions.version })
        .from(fileVersions)
        .where(eq(fileVersions.path, path))
        .orderBy(desc(fileVersions.version))
        .limit(1)
    ).at(0);
    if (newest?.version !== version) continue;
    restored.push({
      path,
      agent:
        privateOwner(path) ?? (await replacedByUser(tx, path))?.author ?? null,
    });
  }
  return restored;
}
