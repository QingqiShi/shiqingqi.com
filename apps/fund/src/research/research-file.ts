import { randomUUID } from "node:crypto";
import { mkdir, rename, rm, utimes, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { ResearchError } from "./research-error.ts";

const FOLDER = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;
const FILE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const MAX_NAME = 200;

/** True for a plain file name of safe characters: no folder, no `..`. */
export function isFileName(name: string): boolean {
  return (
    FILE_NAME.test(name) && !name.includes("..") && name.length <= MAX_NAME
  );
}

/**
 * The path of the file `name` in `folder`, relative to the research folder
 * and written with `/`. Every part must consist of safe characters, so that
 * the path cannot leave the research folder. Denies any other part.
 */
export function researchFile(folder: readonly string[], name: string): string {
  const bad =
    folder.find((part) => !FOLDER.test(part)) ??
    (isFileName(name) ? undefined : name);
  if (bad !== undefined) {
    throw new ResearchError(
      "invalid_key",
      `${JSON.stringify(bad)} cannot be part of a file name in the research folder. Use only letters, digits, dot, dash and underscore.`,
    );
  }
  return [...folder, name].join("/");
}

/** The absolute path of `relative` in `dir`. Denies a path that leaves `dir`. */
export function absolutePath(dir: string, relative: string): string {
  const root = path.resolve(dir);
  const full = path.resolve(root, relative);
  if (!full.startsWith(root + path.sep)) {
    throw new ResearchError(
      "invalid_key",
      `${relative} is not a path inside the research folder.`,
    );
  }
  return full;
}

/** The message of `error`, with the research folder and the home folder removed from every path in it. */
export function relativeMessage(error: unknown, dir: string): string {
  const text = error instanceof Error ? error.message : String(error);
  const root = path.resolve(dir);
  return text
    .replaceAll(root + path.sep, "")
    .replaceAll(root, ".")
    .replaceAll(homedir(), "~");
}

/** A temporary name in the folder of `file`, for a write in progress. */
export function partName(file: string): string {
  return `${file}.${String(process.pid)}.${randomUUID()}.part`;
}

/**
 * Writes `body` to a temporary file in the folder of `file`, and renames it
 * to `file` once the write is complete, so that a reader never sees half a
 * file. Sets the modification time to `fetchedAt`, the time of the fetch.
 */
export async function writeAtomically(
  file: string,
  body: string | Uint8Array,
  fetchedAt: Date,
): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  const part = partName(file);
  try {
    await writeFile(part, body);
    await utimes(part, fetchedAt, fetchedAt);
    await rename(part, file);
  } finally {
    await rm(part, { force: true });
  }
}
