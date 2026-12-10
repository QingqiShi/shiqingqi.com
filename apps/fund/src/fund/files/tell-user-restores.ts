import { and, desc, eq, isNotNull, isNull } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { fileVersions } from "../fund-schema.ts";
import { privateOwner } from "./check-file-path.ts";
import { replacedByUser } from "./replaced-by-user.ts";

/** A file that the user set back to an earlier version, and the agent whose version it replaced. */
export interface RestoredFile {
  path: string;
  /** The agent of the own folder, else the author of the replaced version; null when the runner did not see who that was. */
  agent: string | null;
}

/**
 * The files that the user set back and that the team is told of at the
 * open of `teamSessionId`: each once, and again only when that team session resumes,
 * as a reminder. A file that the team changed again afterwards is left out.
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
