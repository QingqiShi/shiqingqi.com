import { privateOwner } from "./check-file-path.ts";
import type { ListedFolder } from "./file-folder-schema.ts";

function folderParts(path: string): string[] {
  return path.split("/").slice(0, -1);
}

function byCodeUnits(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * A folder in `folder` (`""` for the top), from the first and the last of
 * the `count` files in it, in byte order of their paths. Its path is the
 * deepest folder that holds them all, so a folder that holds only one folder
 * and no files is listed as that folder, and its label has more than one
 * part.
 */
export function listedFolder(
  folder: string,
  { first, last, count }: { first: string; last: string; count: number },
): ListedFolder {
  const a = folderParts(first);
  const b = folderParts(last);
  let shared = 0;
  while (shared < a.length && shared < b.length && a[shared] === b[shared]) {
    shared += 1;
  }
  const path = a.slice(0, shared).join("/");
  return {
    path,
    label: folder === "" ? path : path.slice(folder.length + 1),
    count,
    owner:
      privateOwner(folder) === undefined ? (privateOwner(path) ?? null) : null,
  };
}

/**
 * One level of `files`, which are in `folder` (`""` for the top) and its
 * folders, in byte order of their paths: the files directly in it, and each
 * folder in it (`listedFolder`), by name, with the files inside it.
 */
export function folderLevel<File extends { path: string }>(
  files: readonly File[],
  folder: string,
): { folders: (ListedFolder & { files: File[] })[]; files: File[] } {
  const prefix = folder === "" ? "" : `${folder}/`;
  const direct: File[] = [];
  const byName = new Map<string, File[]>();
  for (const file of files) {
    const below = file.path.slice(prefix.length);
    const slash = below.indexOf("/");
    if (slash === -1) {
      direct.push(file);
      continue;
    }
    const name = below.slice(0, slash);
    byName.set(name, [...(byName.get(name) ?? []), file]);
  }
  const folders = [...byName]
    .toSorted(([a], [b]) => byCodeUnits(a, b))
    .map(([, inside]) => ({
      ...listedFolder(folder, {
        first: inside[0].path,
        last: inside[inside.length - 1].path,
        count: inside.length,
      }),
      files: inside,
    }));
  return { folders, files: direct };
}
