import { mapLimited } from "@tuja/concurrency/map-limited";
import {
  and,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  or,
} from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import type { BlobStore } from "../blobs/types.ts";
import { fileVersions } from "../fund-schema.ts";
import type { FileVersion } from "../types.ts";
import { privateOwner } from "./check-file-path.ts";
import { getFileContent } from "./get-file-content.ts";
import { replacedByUser } from "./replaced-by-user.ts";
import { USER_AUTHOR } from "./restore-file-version.ts";

const CONTENT_READS_AT_ONCE = 16;

export type StoredFile = Pick<FileVersion, "path" | "version"> & {
  /** The sha256 of the content encoded as UTF-8. */
  sha256: string;
  /** Left out when the runner's team folders already hold this content (`held`). */
  content?: string;
  /**
   * Set only for a file that the user restored and that the team is told of
   * in this team session. It lists the sha256 of each version that a team
   * folder can still hold. A folder whose file has one of these hashes is out
   * of date and takes the user's version.
   */
  staleSha256s?: string[];
};

/**
 * A file that the user deleted. A team folder whose copy still has the
 * content of one of its earlier versions (`staleSha256s`) loses the copy.
 */
export interface DeletedFile {
  path: string;
  version: number;
  deleted: true;
  staleSha256s: string[];
}

/** The sha256 of each version from the team's newest up to the user's. A team folder that has not taken the user's version holds one of them. */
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
 * Every file that is neither deleted nor the former team's, in the version
 * that the runner's team folders must hold in the team session
 * `teamSessionId`. A version that the user restored counts only from the
 * team session that tells the team of it (`openTeamSession`). Until then the
 * runner gets the version below it.
 * `held` maps a path to the sha256 of the content that the runner's folders
 * hold. A file with that sha256 comes without its content, and the content is
 * not read from the blob store. A restored file that this team session tells
 * the team of always comes with its content. When `owners` is given, the
 * files in the own folder of any other agent are left out. A file that the
 * user deleted, and that no one wrote again since, comes as a `DeletedFile`.
 */
export async function readAllFiles(
  db: FundDb,
  blobs: BlobStore,
  teamSessionId: string | null,
  held: Readonly<Record<string, string>> = {},
  owners?: readonly string[],
): Promise<(StoredFile | DeletedFile)[]> {
  const latest = db
    .selectDistinctOn([fileVersions.path], {
      path: fileVersions.path,
      version: fileVersions.version,
      deleted: fileVersions.deleted,
      archived: fileVersions.archived,
      author: fileVersions.author,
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
      deleted: latest.deleted,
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
    .where(
      and(
        eq(latest.archived, false),
        or(eq(latest.deleted, false), eq(latest.author, USER_AUTHOR)),
      ),
    )
    .orderBy(latest.path);
  const earlier = await earlierHashes(
    db,
    rows.flatMap(({ path, deleted }) => (deleted ? [path] : [])),
  );
  const files: (StoredFile | DeletedFile)[] = [];
  const unheld = new Set<string>();
  for (const row of rows) {
    const { path, version, sha256 } = row;
    const owner = privateOwner(path);
    if (owners !== undefined && owner !== undefined && !owners.includes(owner))
      continue;
    if (row.deleted) {
      files.push({
        path,
        version,
        deleted: true,
        staleSha256s: earlier.get(path) ?? [],
      });
      continue;
    }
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
    files.push(file);
  }
  return mapLimited(files, CONTENT_READS_AT_ONCE, async (file) =>
    "deleted" in file || !unheld.has(file.path)
      ? file
      : { ...file, content: await getFileContent(blobs, file.sha256) },
  );
}

/** The sha256 of every version of each path that has content. */
async function earlierHashes(
  db: FundDb,
  paths: string[],
): Promise<Map<string, string[]>> {
  const hashes = new Map<string, string[]>();
  if (paths.length === 0) return hashes;
  const rows = await db
    .selectDistinct({ path: fileVersions.path, sha256: fileVersions.sha256 })
    .from(fileVersions)
    .where(
      and(inArray(fileVersions.path, paths), isNotNull(fileVersions.sha256)),
    );
  for (const { path, sha256 } of rows) {
    if (sha256 !== null)
      hashes.set(path, [...(hashes.get(path) ?? []), sha256]);
  }
  return hashes;
}
