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
 * The path, relative to the research folder and with `/`, of the file
 * `name` in `folder`. Every part must be made of safe characters, so that
 * the path cannot leave the research folder. Refuses any other part.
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

/** The absolute path of `relative` in `dir`. Refuses a path that leaves `dir`. */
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

/**
 * A key for a symbol, one to one: in capitals, and each character other
 * than a letter, a digit, a dot or a dash as `_` and its two hex digits,
 * such as `_5EGSPC` for `^GSPC`.
 */
export function symbolKey(symbol: string): string {
  return symbol
    .toUpperCase()
    .replace(
      /[^A-Z0-9.-]/g,
      (char) =>
        `_${char.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0")}`,
    );
}

/** The text of `error` with the research folder and the home folder taken out of every path. */
export function relativeMessage(error: unknown, dir: string): string {
  const text = error instanceof Error ? error.message : String(error);
  const root = path.resolve(dir);
  return text
    .replaceAll(root + path.sep, "")
    .replaceAll(root, ".")
    .replaceAll(homedir(), "~");
}

/** A name in the same folder as `file` for a write in progress. */
export function partName(file: string): string {
  return `${file}.${String(process.pid)}.${randomUUID()}.part`;
}

/**
 * Writes `body` to `file` through a file of another name in the same
 * folder, which gets the name `file` only when it is complete, so that a
 * reader never sees a part of it. The file's modification time is
 * `fetchedAt`, the time of the fetch.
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
