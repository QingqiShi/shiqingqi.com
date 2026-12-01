import { and, desc, eq, isNotNull, isNull } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { fileVersions } from "../fund-schema.ts";
import { privateOwner } from "./check-file-path.ts";
import { replacedByOwner } from "./replaced-by-owner.ts";

/** A file that the owner set back to an earlier version, and the seat whose version it replaced. */
export interface RestoredFile {
  path: string;
  /** The seat of the own folder, else the author of the replaced version; null when the runner did not see who that was. */
  seat: string | null;
}

/**
 * The files that the owner set back and that the team is told of at the
 * open of `meetingId`: each once, and again only when that meeting resumes,
 * as a reminder. A file that the team changed again afterwards is left out.
 */
export async function tellOwnerRestores(
  tx: Pick<FundDb, "select" | "selectDistinctOn" | "update">,
  meetingId: string,
): Promise<RestoredFile[]> {
  await tx
    .update(fileVersions)
    .set({ toldInMeetingId: meetingId })
    .where(
      and(
        isNotNull(fileVersions.restoredFrom),
        isNull(fileVersions.toldInMeetingId),
      ),
    );
  const told = await tx
    .selectDistinctOn([fileVersions.path], {
      path: fileVersions.path,
      version: fileVersions.version,
    })
    .from(fileVersions)
    .where(eq(fileVersions.toldInMeetingId, meetingId))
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
      seat:
        privateOwner(path) ?? (await replacedByOwner(tx, path))?.author ?? null,
    });
  }
  return restored;
}
