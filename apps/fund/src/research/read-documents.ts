import { open, stat } from "node:fs/promises";
import { mapLimited } from "@tuja/concurrency/map-limited";
import { z } from "zod";
import { fetchDue } from "./fetch-due.ts";
import { ResearchError } from "./research-error.ts";
import {
  absolutePath,
  relativeMessage,
  writeAtomically,
} from "./research-file.ts";
import { sourceFailure, type SourceFailure } from "./source-failure.ts";
import type { DocumentRef } from "./types.ts";

const CONCURRENCY = 4;

export interface ReadDocument<T> extends DocumentRef {
  data: T;
}

export interface DocumentsRead<T> {
  /** By key: the stored document, parsed. Every key asked for is here. */
  documents: Map<string, ReadDocument<T>>;
  /** One entry for each failed fetch. The document of such a key is the older stored copy. */
  fetchFailures: SourceFailure[];
}

/**
 * When a read fetches a document. `always` is for a document that can change
 * at any moment. `daily` fetches when `fetchDue` says so. `once` is for a
 * document that never changes, such as a filed document, and fetches it only
 * when it has no file.
 */
export type FetchPolicy = "always" | "daily" | "once";

export interface DocumentsQuery<T> {
  /** The kind of document, such as `yahoo_news`, as the answers name it. */
  source: string;
  keys: readonly string[];
  /** The path of the key's file relative to the research folder, from `researchFile`. */
  file: (key: string) => string;
  policy: FetchPolicy;
  fetch: (key: string) => Promise<string>;
  /** Throws when the text is not a valid answer from the source. */
  parse: (body: string, key: string) => T;
  /** What the document of `key` holds, such as `the financial facts of CLX`. */
  what: (key: string) => string;
  /** What an agent calls to try again for `key`. */
  retry: (key: string) => string;
}

function readableParseError(error: unknown): unknown {
  if (!(error instanceof z.ZodError)) return error;
  const issues = error.issues
    .map((issue) => `${issue.path.map(String).join(".")}: ${issue.message}`)
    .join("; ");
  return new Error(
    `The answer does not have the shape this source gives (${issues})`,
  );
}

function isMissing(error: unknown): boolean {
  return (
    error instanceof Error &&
    "code" in error &&
    (error.code === "ENOENT" || error.code === "ENOTDIR")
  );
}

async function modifiedAt(file: string): Promise<Date | null> {
  try {
    return (await stat(file)).mtime;
  } catch (error) {
    if (isMissing(error)) return null;
    throw error;
  }
}

async function readStored(
  file: string,
): Promise<{ body: string; fetchedAt: Date } | null> {
  let handle;
  try {
    handle = await open(file, "r");
  } catch (error) {
    if (isMissing(error)) return null;
    throw error;
  }
  try {
    const { mtime } = await handle.stat();
    return { body: await handle.readFile("utf8"), fetchedAt: mtime };
  } finally {
    await handle.close();
  }
}

/** Runs `task` on files in the research folder. Any error except a `ResearchError` becomes `storage_failed`, with no absolute path in its message. */
export async function inFolder<T>(
  dir: string,
  task: () => Promise<T>,
): Promise<T> {
  try {
    return await task();
  } catch (error) {
    if (error instanceof ResearchError) throw error;
    throw new ResearchError(
      "storage_failed",
      `The research folder could not be read or written: ${relativeMessage(error, dir)}.`,
    );
  }
}

function wantsFetch(
  policy: FetchPolicy,
  lastFetchedAt: Date | null,
  now: Date,
): boolean {
  switch (policy) {
    case "always":
      return true;
    case "daily":
      return fetchDue(lastFetchedAt, now);
    case "once":
      return lastFetchedAt === null;
  }
}

/**
 * Reads the stored document of each key of `source`: one raw file for each
 * key in the research folder `dir`. It first fetches the keys that `policy`
 * selects, and the new body replaces the file. When `parse` refuses a
 * fetched answer, the fetch counts as failed and nothing is written. A
 * failed fetch returns the stored file and adds a `fetchFailures` entry;
 * when no file is stored, the read is denied with `source_unavailable`. A
 * file that cannot be written denies the read with `storage_failed`.
 */
export async function readDocuments<T>(
  { dir, now }: { dir: string; now: Date },
  { source, keys, file, policy, fetch, parse, what, retry }: DocumentsQuery<T>,
): Promise<DocumentsRead<T>> {
  const wanted = [...new Set(keys)];
  const files = new Map(
    wanted.map((key) => {
      const relative = file(key);
      return [key, { relative, absolute: absolutePath(dir, relative) }];
    }),
  );
  const pathOf = (key: string) => {
    const found = files.get(key);
    if (!found) throw new Error(`No file for the key ${key}.`);
    return found;
  };
  const failed = new Map<string, string>();
  const lastFetched = await inFolder(dir, () =>
    Promise.all(wanted.map((key) => modifiedAt(pathOf(key).absolute))),
  );
  await mapLimited(
    wanted.filter((_, index) => wantsFetch(policy, lastFetched[index], now)),
    CONCURRENCY,
    async (key) => {
      let body;
      try {
        body = await fetch(key);
        parse(body, key);
      } catch (error) {
        failed.set(key, relativeMessage(readableParseError(error), dir));
        return;
      }
      await inFolder(dir, () =>
        writeAtomically(pathOf(key).absolute, body, now),
      );
    },
  );
  const stored = await inFolder(dir, () =>
    Promise.all(wanted.map((key) => readStored(pathOf(key).absolute))),
  );
  const unanswered = wanted.filter((_, index) => stored[index] === null);
  if (unanswered.length > 0) {
    const errors = unanswered.map(
      (key) => `${what(key)}: ${failed.get(key) ?? "no file"}`,
    );
    throw new ResearchError(
      "source_unavailable",
      `The source did not answer (${errors.join("; ")}), and no copy is stored. Try again in a moment${wanted.length > unanswered.length ? ", or leave these out to read the others" : ""}.`,
    );
  }
  const documents = new Map<string, ReadDocument<T>>();
  wanted.forEach((key, index) => {
    const copy = stored[index];
    if (!copy) return;
    documents.set(key, {
      source,
      key,
      file: pathOf(key).relative,
      fetchedAt: copy.fetchedAt.toISOString(),
      data: parse(copy.body, key),
    });
  });
  return {
    documents,
    fetchFailures: [...failed]
      .map(([key, error]) =>
        sourceFailure({ source, key }, error, {
          what: what(key),
          retry: retry(key),
        }),
      )
      .sort((a, b) => a.key.localeCompare(b.key)),
  };
}
