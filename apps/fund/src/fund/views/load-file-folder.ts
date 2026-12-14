import "server-only";
import type { FundDb } from "#src/db/types.ts";
import type {
  FileFolderView,
  FileListItem,
  FileTeam,
} from "../files/file-folder-schema.ts";
import { folderLevel } from "../files/folder-level.ts";
import {
  listFolder,
  listShownFiles,
  type ShownFile,
} from "../files/list-shown-files.ts";
import { exchangeDate } from "../market/exchange-date.ts";
import { MARKET_TIME_ZONE } from "../trading-terms.ts";

/** A folder with more files than this loads only when the reader opens it. */
const MAX_FILES_LOADED_WITH_PAGE = 50;

function listItem(file: ShownFile): FileListItem {
  return {
    path: file.path,
    version: file.version,
    reason: file.reason,
    author: file.author,
    authorAmong: file.authorAmong ?? [],
    restoredFrom: file.restoredFrom,
    writtenOn: exchangeDate(file.createdAt, MARKET_TIME_ZONE),
  };
}

/**
 * `files`, which are in `folder` and its folders, as the files page lists
 * them. `depth` is how many levels of folders below it to give with their
 * contents as well, each of at most `MAX_FILES_LOADED_WITH_PAGE` files.
 */
function folderView(
  files: readonly ShownFile[],
  folder: string,
  depth: number,
): FileFolderView {
  const level = folderLevel(files, folder);
  return {
    folders: level.folders.map(({ files: inside, ...entry }) =>
      depth > 0 && entry.count <= MAX_FILES_LOADED_WITH_PAGE
        ? { ...entry, contents: folderView(inside, entry.path, depth - 1) }
        : entry,
    ),
    files: level.files.map(listItem),
  };
}

export interface FilesPageTeam {
  root: FileFolderView;
  count: number;
}

/**
 * Both teams' files for the files page, from one query: the current team's
 * folders two levels deep, the former team's top level, and the reasons of
 * the files that the page shows at once, for its translations. A folder that
 * the page does not load with it loads when the reader opens it
 * (`loadFileFolder`).
 */
export async function loadFilesPage(db: FundDb): Promise<{
  current: FilesPageTeam;
  former: FilesPageTeam;
  reasons: string[];
}> {
  const files = await listShownFiles(db);
  const team = (shown: ShownFile[], depth: number): FilesPageTeam => ({
    root: folderView(shown, "", depth),
    count: shown.length,
  });
  const current = team(
    files.filter((file) => !file.archived),
    2,
  );
  const former = team(
    files.filter((file) => file.archived),
    0,
  );
  return {
    current,
    former,
    reasons: [current.root, former.root].flatMap(reasonsIn),
  };
}

function reasonsIn(folder: FileFolderView): string[] {
  return [
    ...folder.files.map((file) => file.reason),
    ...folder.folders.flatMap((entry) =>
      entry.contents ? reasonsIn(entry.contents) : [],
    ),
  ];
}

/** One level of a team's files in `folder`, for a folder that the reader opens on the files page. */
export async function loadFileFolder(
  db: FundDb,
  { team, folder }: { team: FileTeam; folder: string },
): Promise<FileFolderView> {
  const level = await listFolder(db, {
    folder,
    archived: team === "former",
  });
  return { folders: level.folders, files: level.files.map(listItem) };
}
