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
  /** When there is no author: the agents, one of whom made the change. */
  authorAmong?: readonly string[];
  /** The version whose content the user restored. */
  restoredFrom?: number;
  teamSessionId?: string | null;
  /**
   * Set when the runner found the change in a team folder. `holds` is the
   * version of the file that the folder took from the server, if it took one.
   */
  folder?: { holds?: number };
}

/**
 * True when the team made this change without knowing of the user's
 * restore. That means the user restored the file, the team folder that the
 * change comes from has not taken the restored version, and the team has not
 * been told of the restore yet or was told of it in this team session.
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
 * Adds the next version of a file. Only one writer at a time can add to a
 * file. `next` receives the version that the new one follows and returns the
 * new version's content, or throws to refuse it. When the team changes a file
 * that the user restored, and the team made the change without knowing of the
 * restore (`userVersionStands`), the team's version goes below the user's.
 * The user's version stays the newest, and its number goes up by one.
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
      archived: _archived,
      ...info
    } = row;
    return info;
  });
}
