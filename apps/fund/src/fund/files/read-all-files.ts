import { createHash } from "node:crypto";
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
  sql,
} from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { fileVersions } from "../fund-schema.ts";
import type { FileVersion } from "../types.ts";
import { replacedByOwner } from "./replaced-by-owner.ts";

export type StoredFile = Pick<FileVersion, "path" | "version"> & {
  /** The sha256 of the content, as UTF-8. */
  sha256: string;
  /** Left out when the runner's folder holds this content already (`held`). */
  content?: string;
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
 * Every file that is not deleted, as the runner's folders must hold it in
 * the meeting `meetingId`. A version that the owner set back counts only
 * from the open that tells the team of it; until then the runner gets the
 * version below. `held` gives, by path, the sha256 of what the runner's
 * folders hold: a file whose content is that comes without its content,
 * which stays in the database.
 */
export async function readAllFiles(
  db: FundDb,
  meetingId: string | null,
  held: Readonly<Record<string, string>> = {},
): Promise<StoredFile[]> {
  const latest = db
    .selectDistinctOn([fileVersions.path], {
      path: fileVersions.path,
      version: fileVersions.version,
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
    .orderBy(fileVersions.path, desc(fileVersions.version))
    .as("latest");
  const rows = await db
    .select({
      id: fileVersions.id,
      path: latest.path,
      version: latest.version,
      restoredFrom: latest.restoredFrom,
      toldInMeetingId: latest.toldInMeetingId,
      sha256: sql<string>`encode(sha256(convert_to(${fileVersions.content}, 'UTF8')), 'hex')`,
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
  const unheld: string[] = [];
  for (const row of rows) {
    const { path, version } = row;
    const toldNow =
      row.restoredFrom !== null &&
      meetingId !== null &&
      row.toldInMeetingId === meetingId;
    const file: StoredFile = {
      path,
      version,
      sha256: row.sha256,
      ...(toldNow
        ? { staleSha256s: await staleHashes(db, path, version) }
        : {}),
    };
    if (toldNow || !Object.hasOwn(held, path) || held[path] !== row.sha256) {
      unheld.push(row.id);
    }
    stored.push(file);
  }
  const contents = new Map(
    unheld.length === 0
      ? []
      : (
          await db
            .select({ path: fileVersions.path, content: fileVersions.content })
            .from(fileVersions)
            .where(inArray(fileVersions.id, unheld))
        ).map((row) => [row.path, row.content]),
  );
  return stored.map((file) => {
    const content = contents.get(file.path);
    return content === undefined ? file : { ...file, content };
  });
}
