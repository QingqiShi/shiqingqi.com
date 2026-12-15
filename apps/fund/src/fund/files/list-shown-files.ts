import {
  and,
  count,
  desc,
  eq,
  notInArray,
  or,
  sql,
  type AnyColumn,
  type SQL,
} from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { fileVersions } from "../fund-schema.ts";
import { RISK_POLICY_PATH } from "./check-file-path.ts";
import type { ListedFolder } from "./file-folder-schema.ts";
import { listedFolder } from "./folder-level.ts";

/** The former team's files with pages of their own, which the list of files leaves out. */
const OWN_PAGE_PATHS = [RISK_POLICY_PATH];

/**
 * The newest version of each file that the files page lists, of the files
 * whose path starts with `prefix`. It takes the newest version first and
 * then leaves out a deleted file, so that no older version of a deleted file
 * shows. It also leaves out the former risk policy, which has a page of its
 * own. A file that the current team writes at that path is listed.
 */
function shownFiles(db: FundDb, prefix: string) {
  const newest = db
    .selectDistinctOn([fileVersions.path], {
      path: fileVersions.path,
      version: fileVersions.version,
      deleted: fileVersions.deleted,
      reason: fileVersions.reason,
      author: fileVersions.author,
      authorAmong: fileVersions.authorAmong,
      restoredFrom: fileVersions.restoredFrom,
      createdAt: fileVersions.createdAt,
      archived: fileVersions.archived,
    })
    .from(fileVersions)
    .where(
      prefix === ""
        ? undefined
        : sql`starts_with(${fileVersions.path}, ${prefix})`,
    )
    .orderBy(fileVersions.path, desc(fileVersions.version))
    .as("newest");
  return db.$with("shown").as(
    db
      .select()
      .from(newest)
      .where(
        and(
          eq(newest.deleted, false),
          or(
            eq(newest.archived, false),
            notInArray(newest.path, OWN_PAGE_PATHS),
          ),
        ),
      ),
  );
}

export interface ShownFile {
  path: string;
  version: number;
  reason: string;
  author: string | null;
  authorAmong: string[] | null;
  restoredFrom: number | null;
  createdAt: Date;
  archived: boolean;
}

function listedColumns(shown: ReturnType<typeof shownFiles>) {
  return {
    path: shown.path,
    version: shown.version,
    reason: shown.reason,
    author: shown.author,
    authorAmong: shown.authorAmong,
    restoredFrom: shown.restoredFrom,
    createdAt: shown.createdAt,
    archived: shown.archived,
  };
}

const byteOrder = (value: SQL | AnyColumn) => sql`${value} collate "C"`;

/** The files that the files page lists (`shownFiles`), of both teams, in byte order of their paths. */
export async function listShownFiles(db: FundDb): Promise<ShownFile[]> {
  const shown = shownFiles(db, "");
  return db
    .with(shown)
    .select(listedColumns(shown))
    .from(shown)
    .orderBy(byteOrder(shown.path));
}

/**
 * One level of one team's files that the files page lists (`shownFiles`),
 * in `folder` (`""` for the top): the files directly in it, and each folder
 * in it (`listedFolder`), as `folderLevel` gives them from all the files.
 */
export async function listFolder(
  db: FundDb,
  { folder, archived }: { folder: string; archived: boolean },
): Promise<{ folders: ListedFolder[]; files: ShownFile[] }> {
  const prefix = folder === "" ? "" : `${folder}/`;
  const shown = shownFiles(db, prefix);
  const below = sql`substr(${shown.path}, ${prefix.length + 1})`;
  const name = sql`split_part(${below}, '/', 1)`;
  const [files, folders] = await Promise.all([
    db
      .with(shown)
      .select(listedColumns(shown))
      .from(shown)
      .where(and(eq(shown.archived, archived), sql`strpos(${below}, '/') = 0`))
      .orderBy(byteOrder(shown.path)),
    db
      .with(shown)
      .select({
        name: byteOrder(name),
        count: sql<number>`count(*)::int`,
        first: sql<string>`min(${byteOrder(shown.path)})`,
        last: sql<string>`max(${byteOrder(shown.path)})`,
      })
      .from(shown)
      .where(and(eq(shown.archived, archived), sql`strpos(${below}, '/') > 0`))
      .groupBy(sql`1`)
      .orderBy(sql`1`),
  ]);
  return {
    files,
    folders: folders.map((row) => listedFolder(folder, row)),
  };
}

/** The number of files that the files page lists, of both teams. */
export async function countListedFiles(db: FundDb): Promise<number> {
  const shown = shownFiles(db, "");
  const [row] = await db.with(shown).select({ count: count() }).from(shown);
  return row.count;
}
