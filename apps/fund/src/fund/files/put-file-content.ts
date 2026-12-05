import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import { eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import type { BlobStore } from "../blobs/types.ts";
import { fileVersions } from "../fund-schema.ts";

/** A file's content as a version names it: its blob is `files/<sha256>.gz`. */
export interface StoredContent {
  /** The sha256 of the content as UTF-8, in hex. */
  sha256: string;
  /** The length of the content in characters. */
  size: number;
}

export function contentSha256(content: string): string {
  return createHash("sha256").update(content, "utf8").digest("hex");
}

/** The length in code points, as Postgres's `char_length` counted it for the versions that migration 0008 moved. */
export function contentSize(content: string): number {
  let size = 0;
  for (const _codePoint of content) size += 1;
  return size;
}

export function fileContentPathname(sha256: string): string {
  return `files/${sha256}.gz`;
}

/**
 * Puts the content in the blob store, unless a version already names it. A
 * blob is named by its content, so a put of the same content writes the same
 * bytes, and a blob is never deleted: preview and production share the store.
 */
export async function putFileContent(
  db: Pick<FundDb, "select">,
  blobs: BlobStore,
  content: string,
): Promise<StoredContent> {
  const stored = { sha256: contentSha256(content), size: contentSize(content) };
  const named = await db
    .select({ id: fileVersions.id })
    .from(fileVersions)
    .where(eq(fileVersions.sha256, stored.sha256))
    .limit(1);
  if (named.length === 0) {
    await blobs.put(
      fileContentPathname(stored.sha256),
      gzipSync(Buffer.from(content, "utf8")),
    );
  }
  return stored;
}
