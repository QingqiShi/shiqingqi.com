import { gzipSync } from "node:zlib";
import { mapLimited } from "@tuja/concurrency/map-limited";
import { z } from "zod";
import type { BlobStore } from "../blobs/types.ts";
import { getFileContent } from "./get-file-content.ts";
import { contentSha256, fileContentPathname } from "./put-file-content.ts";

/** A `pg` client or PGlite: both answer `query` with the rows. */
export interface Queryable {
  query: (text: string, params?: unknown[]) => Promise<{ rows: unknown[] }>;
}

const BATCH = 100;
const PUTS_AT_ONCE = 8;

const parkedSchema = z.array(
  z.object({ sha256: z.string(), content: z.string() }),
);

/**
 * Moves the contents that migration `0008_file_contents_to_blobs` took out of
 * `file_versions` and parked in `file_contents_to_move` into the blob store,
 * then drops that table. A content leaves the database only once its blob
 * reads back as it, and a run that stops is taken up again by the next one.
 * It runs after each migration, under the same lock; once the table is gone
 * it does nothing.
 */
export async function moveFileContents(
  client: Queryable,
  blobs: BlobStore | null,
): Promise<number> {
  const { rows } = await client.query(
    "select to_regclass('file_contents_to_move') is not null as parked",
  );
  if (!z.array(z.object({ parked: z.boolean() })).parse(rows)[0].parked) {
    return 0;
  }
  let moved = 0;
  for (;;) {
    const parked = parkedSchema.parse(
      (
        await client.query(
          `select sha256, content from file_contents_to_move order by sha256 limit ${String(BATCH)}`,
        )
      ).rows,
    );
    if (parked.length === 0) break;
    if (blobs === null) {
      throw new Error(
        "The database holds file contents to move into the blob store, and there is no blob store.",
      );
    }
    await mapLimited(parked, PUTS_AT_ONCE, async ({ sha256, content }) => {
      if (contentSha256(content) !== sha256) {
        throw new Error(`The parked file content ${sha256} has another hash.`);
      }
      await blobs.put(
        fileContentPathname(sha256),
        gzipSync(Buffer.from(content, "utf8")),
      );
      await getFileContent(blobs, sha256);
    });
    await client.query(
      `delete from file_contents_to_move where sha256 in (${parked.map((_, i) => `$${String(i + 1)}`).join(", ")})`,
      parked.map(({ sha256 }) => sha256),
    );
    moved += parked.length;
  }
  await client.query("drop table file_contents_to_move");
  return moved;
}
