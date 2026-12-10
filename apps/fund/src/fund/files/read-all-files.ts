import { mapLimited } from "@tuja/concurrency/map-limited";
import { and, desc, eq, gte, isNotNull, isNull, lt, or } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import type { BlobStore } from "../blobs/types.ts";
import { fileVersions } from "../fund-schema.ts";
import type { FileVersion } from "../types.ts";
import { getFileContent } from "./get-file-content.ts";
import { replacedByUser } from "./replaced-by-user.ts";

const CONTENT_READS_AT_ONCE = 16;

export type StoredFile = Pick<FileVersion, "path" | "version"> & {
  /** The sha256 of the content, as UTF-8. */
  sha256: string;
  /** Left out when the runner's folder holds this content already (`held`). */
  content?: string;
  /**
   * For a file that the user set back and that the team is told of in this
   * team session: the sha256 of each version that a folder of the runner can
   * still hold. A folder with such content is out of date and takes the
   * user's version.
   */
  staleSha256s?: string[];
};

/** The versions from the team's newest up to the user's: what a folder that has not taken the user's version holds. */
async function staleHashes(
  db: FundDb,
  path: string,
  version: number,
): Promise<string[]> {
  const from = (await replacedByUser(db, path))?.version ?? 1;
  const older = await db
    .select({ sha256: fileVersions.sha256 })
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
      older.flatMap(({ sha256 }) => (sha256 === null ? [] : [sha256])),
    ),
  ];
}

/**
 * Every file that is not deleted, as the runner's folders must hold it in
 * the team session `teamSessionId`. A version that the user set back counts only
 * from the open that tells the team of it; until then the runner gets the
 * version below. `held` gives, by path, the sha256 of what the runner's
 * folders hold: a file whose content is that comes without its content,
 * which is not read from the blob store.
 */
export async function readAllFiles(
  db: FundDb,
  blobs: BlobStore,
  teamSessionId: string | null,
  held: Readonly<Record<string, string>> = {},
): Promise<StoredFile[]> {
  const latest = db
    .selectDistinctOn([fileVersions.path], {
      path: fileVersions.path,
      version: fileVersions.version,
      deleted: fileVersions.deleted,
      restoredFrom: fileVersions.restoredFrom,
      toldInTeamSessionId: fileVersions.toldInTeamSessionId,
    })
    .from(fileVersions)
    .where(
      or(
        isNull(fileVersions.restoredFrom),
        isNotNull(fileVersions.toldInTeamSessionId),
      ),
    )
    .orderBy(fileVersions.path, desc(fileVersions.version))
    .as("latest");
  const rows = await db
    .select({
      path: latest.path,
      version: latest.version,
      restoredFrom: latest.restoredFrom,
      toldInTeamSessionId: latest.toldInTeamSessionId,
      sha256: fileVersions.sha256,
    })
    .from(latest)
    .innerJoin(
      fileVersions,
      and(
        eq(fileVersions.path, latest.path),
        eq(fileVersions.version, latest.version),
      ),
    )
    .where(eq(latest.deleted, false))
    .orderBy(latest.path);
  const stored: StoredFile[] = [];
  const unheld = new Set<string>();
  for (const row of rows) {
    const { path, version, sha256 } = row;
    if (sha256 === null)
      throw new Error(`${path} is not deleted and has no content.`);
    const toldNow =
      row.restoredFrom !== null &&
      teamSessionId !== null &&
      row.toldInTeamSessionId === teamSessionId;
    const file: StoredFile = {
      path,
      version,
      sha256,
      ...(toldNow
        ? { staleSha256s: await staleHashes(db, path, version) }
        : {}),
    };
    if (toldNow || !Object.hasOwn(held, path) || held[path] !== sha256) {
      unheld.add(path);
    }
    stored.push(file);
  }
  return mapLimited(stored, CONTENT_READS_AT_ONCE, async (file) =>
    unheld.has(file.path)
      ? { ...file, content: await getFileContent(blobs, file.sha256) }
      : file,
  );
}
