import "server-only";
import type { FundDb } from "#src/db/types.ts";
import type { BlobStore } from "../blobs/types.ts";
import { fileHistory } from "../files/file-history.ts";
import { readFile } from "../files/read-file.ts";
import { requireFileBlobs } from "../files/require-file-blobs.ts";
import { exchangeDate } from "../market/exchange-date.ts";
import { ServerError } from "../server-error.ts";
import { MARKET_TIME_ZONE } from "../trading-terms.ts";

export interface FileVersionView {
  version: number;
  deleted: boolean;
  reason: string;
  /** An agent, or `owner` for the user; null when the runner did not see which agent made the change. */
  author: string | null;
  /** When there is no author: the agents, one of whom made the change. */
  authorAmong: readonly string[];
  /** The version whose content the user restored with this version. */
  restoredFrom: number | null;
  /** The New York date when the version was written. */
  writtenOn: string;
  /** True for a version of the former team, which no agent reads. */
  archived: boolean;
}

export interface VersionedFileView {
  path: string;
  /** The version on screen, with its content. It is the newest version that is not a delete, unless the page asked for another. */
  shown: FileVersionView & { content: string };
  latestVersion: number;
  /** True when the newest version deletes the file. */
  deletedNow: boolean;
  /** Newest first. */
  versions: FileVersionView[];
}

function view(row: {
  version: number;
  deleted: boolean;
  reason: string;
  author: string | null;
  authorAmong: string[] | null;
  restoredFrom: number | null;
  createdAt: Date;
  archived: boolean;
}): FileVersionView {
  return {
    version: row.version,
    deleted: row.deleted,
    reason: row.reason,
    author: row.author,
    authorAmong: row.authorAmong ?? [],
    restoredFrom: row.restoredFrom,
    writtenOn: exchangeDate(row.createdAt, MARKET_TIME_ZONE),
    archived: row.archived,
  };
}

/** What a page reads of a file's history: every version, or with `archivedOnly` the former team's versions alone. */
interface HistoryOptions {
  archivedOnly?: boolean;
}

async function historyOf(
  db: FundDb,
  path: string,
  { archivedOnly = false }: HistoryOptions,
) {
  const history = await fileHistory(db, { path });
  return archivedOnly ? history.filter((row) => row.archived) : history;
}

/**
 * The newest version of a file that is not a delete, without its content.
 * Null when there is no such file or every version deletes it.
 */
export async function loadLatestFileVersion(
  db: FundDb,
  path: string,
  options: HistoryOptions = {},
): Promise<FileVersionView | null> {
  try {
    const history = await historyOf(db, path, options);
    const latest = history.find((row) => !row.deleted);
    return latest === undefined ? null : view(latest);
  } catch (error) {
    if (error instanceof ServerError) return null;
    throw error;
  }
}

/**
 * A file of the team with its history. Null when there is no such file,
 * version or path. A version that deletes the file has no content, so the
 * page shows the version before it.
 */
export async function loadVersionedFile(
  db: FundDb,
  blobs: BlobStore | null,
  path: string,
  version?: number,
  options: HistoryOptions = {},
): Promise<VersionedFileView | null> {
  const store = requireFileBlobs(blobs);
  try {
    const history = await historyOf(db, path, options);
    const latest = history.at(0);
    if (latest === undefined) return null;
    if (
      version !== undefined &&
      !history.some((row) => row.version === version)
    ) {
      return null;
    }
    const wanted =
      version ?? history.find((row) => !row.deleted)?.version ?? null;
    if (wanted === null) return null;
    let row = await readFile(db, store, { path, version: wanted });
    if (row.deleted && wanted > 1) {
      row = await readFile(db, store, { path, version: wanted - 1 });
    }
    return {
      path,
      shown: { ...view(row), content: row.content },
      latestVersion: latest.version,
      deletedNow: latest.deleted,
      versions: history.map(view),
    };
  } catch (error) {
    if (error instanceof ServerError) return null;
    throw error;
  }
}
