import { runTransaction } from "@tuja/server-db/run-transaction";
import { and, desc, eq, lt } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { files, fileVersions } from "../fund-schema.ts";
import type { FileVersion } from "../types.ts";
import { checkFilePath } from "./check-file-path.ts";
import type { FileVersionInfo } from "./file-version-info.ts";

export interface FileChange {
  path: string;
  /** May be empty. */
  reason: string;
  /** An agent, or `owner` for the user; null when the runner did not see which agent made the change. */
  author: string | null;
  /** With no author: the agents of which one made the change. */
  authorAmong?: readonly string[];
  /** The version whose content the user puts back. */
  restoredFrom?: number;
  teamSessionId?: string | null;
  /**
   * A change that the runner found in a folder: the version of the file that
   * the folder took from the server, when it took one.
   */
  folder?: { holds?: number };
}

/**
 * The user set the file back, and the folder that the change comes from
 * has not taken that version: the team made the change and did not know.
 * It holds until the first day after the one that told the team.
 */
function userVersionStands(
  latest: FileVersion | undefined,
  folder: FileChange["folder"],
  teamSessionId: string | null,
): latest is FileVersion {
  return (
    folder !== undefined &&
    latest !== undefined &&
    latest.restoredFrom !== null &&
    latest.version !== folder.holds &&
    (latest.toldInTeamSessionId === null ||
      latest.toldInTeamSessionId === teamSessionId)
  );
}

/**
 * Adds the next version of a file, one writer at a time. `next` gives its
 * content, or denies. A change of the team to a file that the user set
 * back, made before the team took the user's version, goes below that
 * version: the user's stays the newest, and its number moves up by one.
 */
export async function addFileVersion(
  db: FundDb,
  {
    path,
    reason,
    author,
    authorAmong = [],
    restoredFrom,
    teamSessionId = null,
    folder,
  }: FileChange,
  next: (latest: FileVersion | undefined) => {
    sha256: string | null;
    size: number;
    deleted: boolean;
  },
): Promise<FileVersionInfo> {
  checkFilePath(path);
  return runTransaction(db, async (tx) => {
    await tx.insert(files).values({ path }).onConflictDoNothing();
    await tx.select().from(files).where(eq(files.path, path)).for("update");
    const latest = (
      await tx
        .select()
        .from(fileVersions)
        .where(eq(fileVersions.path, path))
        .orderBy(desc(fileVersions.version))
        .limit(1)
    ).at(0);
    const stands = userVersionStands(latest, folder, teamSessionId)
      ? latest
      : undefined;
    const below =
      stands === undefined
        ? latest
        : (
            await tx
              .select()
              .from(fileVersions)
              .where(
                and(
                  eq(fileVersions.path, path),
                  lt(fileVersions.version, stands.version),
                ),
              )
              .orderBy(desc(fileVersions.version))
              .limit(1)
          ).at(0);
    const { sha256, size, deleted } = next(below);
    if (stands !== undefined) {
      await tx
        .update(fileVersions)
        .set({ version: stands.version + 1 })
        .where(eq(fileVersions.id, stands.id));
    }
    const [row] = await tx
      .insert(fileVersions)
      .values({
        path,
        version: stands?.version ?? (latest?.version ?? 0) + 1,
        sha256,
        size,
        deleted,
        reason: reason.trim(),
        author,
        authorAmong: author === null ? [...authorAmong] : null,
        restoredFrom,
        teamSessionId,
      })
      .returning();
    const {
      id: _id,
      sha256: _sha256,
      toldInTeamSessionId: _told,
      ...info
    } = row;
    return info;
  });
}
