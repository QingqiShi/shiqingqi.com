import { and, eq, gt, lte } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import type { BlobStore } from "../blobs/types.ts";
import type { TranscriptEntry } from "../runner/transcript-entry.ts";
import { ServerError } from "../server-error.ts";
import { encodeTranscript, transcriptPathname } from "./encode-transcript.ts";
import { deleteUnnamed } from "./load-transcript.ts";
import { transcriptChunks } from "./transcript-schema.ts";

export interface TranscriptChunk {
  agentSessionId: string;
  fromLine: number;
  toLine: number;
  entries: readonly TranscriptEntry[];
}

/**
 * Stores a part of an agent's transcript in the blob store, and its row in
 * `transcript_chunks`. When the site already has the part's first line, the
 * part is not stored again, and the answer gives the line up to which the
 * site has it. So a resend, or a part cut at other lines, changes nothing. A
 * part with no entries stores nothing.
 */
export async function reportTranscript(
  db: FundDb,
  blobs: BlobStore | null,
  {
    teamSessionId,
    agent,
    chunk,
  }: { teamSessionId: string; agent: string; chunk: TranscriptChunk },
): Promise<{ toLine: number; kept: boolean }> {
  const { agentSessionId, fromLine, toLine, entries } = chunk;
  if (blobs === null) {
    throw new ServerError(
      503,
      "not_configured",
      "This server keeps no transcripts.",
    );
  }
  if (toLine <= fromLine) {
    throw new ServerError(
      400,
      "invalid_input",
      "The input is not valid: toLine must be after fromLine.",
    );
  }
  if (entries.some((entry) => entry.line < fromLine || entry.line >= toLine)) {
    throw new ServerError(
      400,
      "invalid_input",
      "The input is not valid: every entry's line must be at least fromLine and less than toLine.",
    );
  }
  const covering = (
    await db
      .select({ toLine: transcriptChunks.toLine })
      .from(transcriptChunks)
      .where(
        and(
          eq(transcriptChunks.teamSessionId, teamSessionId),
          eq(transcriptChunks.agentSessionId, agentSessionId),
          lte(transcriptChunks.fromLine, fromLine),
          gt(transcriptChunks.toLine, fromLine),
        ),
      )
      .limit(1)
  ).at(0);
  if (covering !== undefined) return { toLine: covering.toLine, kept: false };
  if (entries.length === 0) return { toLine, kept: false };

  const times = entries.map((entry) => Date.parse(entry.at));
  const firstAt = times.reduce((a, b) => Math.min(a, b));
  const lastAt = times.reduce((a, b) => Math.max(a, b));
  const pathname = transcriptPathname(
    teamSessionId,
    agent,
    agentSessionId,
    fromLine,
    toLine,
  );
  const { gzipped, bytes } = encodeTranscript(entries);
  await blobs.put(pathname, gzipped);
  const kept = await db
    .insert(transcriptChunks)
    .values({
      teamSessionId,
      agent,
      agentSessionId,
      fromLine,
      toLine,
      pathname,
      bytes,
      firstAt: new Date(firstAt),
      lastAt: new Date(lastAt),
    })
    .onConflictDoNothing()
    .returning({ toLine: transcriptChunks.toLine })
    .catch(async (error: unknown) => {
      await deleteUnnamed(db, blobs, pathname);
      throw error;
    });
  if (kept.length > 0) return { toLine, kept: true };
  await blobs.delete([pathname]);
  const existing = (
    await db
      .select({ toLine: transcriptChunks.toLine })
      .from(transcriptChunks)
      .where(
        and(
          eq(transcriptChunks.teamSessionId, teamSessionId),
          eq(transcriptChunks.agentSessionId, agentSessionId),
          eq(transcriptChunks.fromLine, fromLine),
        ),
      )
  ).at(0);
  return { toLine: existing?.toLine ?? toLine, kept: false };
}
