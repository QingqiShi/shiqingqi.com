import { and, eq, inArray, sql } from "drizzle-orm";
import "server-only";
import { assistantFiles } from "#src/db/schema.ts";
import type { Transaction } from "#src/trips/as-viewer.ts";
import { callFunction } from "./call-function.ts";

/** The bytes of a file with their media type. */
export interface FileBytes {
  mediaType: string;
  data: Uint8Array;
}

/**
 * Adds a file to a conversation of the viewer, for the turn that holds the
 * conversation, and gives the id of the file. Null when that turn does not
 * hold it.
 */
async function add(
  tx: Transaction,
  conversationId: string,
  turnId: string,
  file: FileBytes,
): Promise<string | null> {
  const base64 = Buffer.from(file.data).toString("base64");
  return callFunction<string | null>(
    tx,
    sql`public.assistant_add_file(${conversationId}::uuid, ${turnId}::uuid, ${file.mediaType}, pg_catalog.decode(${base64}, 'base64'))`,
  );
}

/** The files of a conversation of the viewer with these ids, by id. Row-level security returns no file of another user. */
async function read(
  tx: Transaction,
  conversationId: string,
  ids: readonly string[],
): Promise<Map<string, FileBytes>> {
  if (ids.length === 0) return new Map();
  const rows = await tx
    .select({
      id: assistantFiles.id,
      mediaType: assistantFiles.mediaType,
      data: assistantFiles.data,
    })
    .from(assistantFiles)
    .where(
      and(
        eq(assistantFiles.conversationId, conversationId),
        inArray(assistantFiles.id, [...ids]),
      ),
    );
  return new Map(
    rows.map(({ id, mediaType, data }) => [
      id,
      { mediaType, data: new Uint8Array(data) },
    ]),
  );
}

/** The stored files of conversations: what users attached or pasted, and the parts that the model read from them. Rows are only added. */
export const files = { add, read };
