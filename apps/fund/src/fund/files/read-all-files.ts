import { createHash } from "node:crypto";
import { and, desc, eq, gte, isNotNull, isNull, lt, or } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { fileVersions } from "../fund-schema.ts";
import type { FileVersion } from "../types.ts";
import { replacedByOwner } from "./replaced-by-owner.ts";

export type StoredFile = Pick<FileVersion, "path" | "version" | "content"> & {
  /**
   * For a file that the owner set back and that the team is told of in this
   * meeting: the sha256 of each version that a folder of the runner can
   * still hold. A folder with such content is out of date and takes the
   * owner's version.
   */
  staleSha256s?: string[];
};

function sha256(content: string): string {
  return createHash("sha256").update(content).digest("hex");
}

/** The versions from the team's newest up to the owner's: what a folder that has not taken the owner's version holds. */
async function staleHashes(
  db: FundDb,
  path: string,
  version: number,
): Promise<string[]> {
  const from = (await replacedByOwner(db, path))?.version ?? 1;
  const older = await db
    .select({ content: fileVersions.content, deleted: fileVersions.deleted })
    .from(fileVersions)
    .where(
      and(
        eq(fileVersions.path, path),
        gte(fileVersions.version, from),
        lt(fileVersions.version, version),
      ),
    );
  return [
    ...new Set(
      older.filter(({ deleted }) => !deleted).map((row) => sha256(row.content)),
    ),
  ];
}

/**
 * The content of every file that is not deleted, as the runner's folders
 * must hold it in the meeting `meetingId`. A version that the owner set
 * back counts only from the open that tells the team of it; until then the
 * runner gets the version below.
 */
export async function readAllFiles(
  db: FundDb,
  meetingId: string | null,
): Promise<StoredFile[]> {
  const latest = await db
    .selectDistinctOn([fileVersions.path], {
      path: fileVersions.path,
      version: fileVersions.version,
      content: fileVersions.content,
      deleted: fileVersions.deleted,
      restoredFrom: fileVersions.restoredFrom,
      toldInMeetingId: fileVersions.toldInMeetingId,
    })
    .from(fileVersions)
    .where(
      or(
        isNull(fileVersions.restoredFrom),
        isNotNull(fileVersions.toldInMeetingId),
      ),
    )
    .orderBy(fileVersions.path, desc(fileVersions.version));
  const stored: StoredFile[] = [];
  for (const file of latest) {
    if (file.deleted) continue;
    const { path, version, content } = file;
    const toldNow =
      file.restoredFrom !== null &&
      meetingId !== null &&
      file.toldInMeetingId === meetingId;
    stored.push({
      path,
      version,
      content,
      ...(toldNow
        ? { staleSha256s: await staleHashes(db, path, version) }
        : {}),
    });
  }
  return stored;
}
