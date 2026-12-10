import { runTransaction } from "@tuja/server-db/run-transaction";
import { and, eq, inArray } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import type { BlobStore } from "../blobs/types.ts";
import { teamSessions } from "../fund-schema.ts";
import type { TranscriptEntry } from "../runner/transcript-entry.ts";
import {
  decodeTranscript,
  encodeTranscript,
  joinParts,
  transcriptPathname,
} from "./encode-transcript.ts";
import { transcriptChunks } from "./transcript-schema.ts";

type ChunkRow = typeof transcriptChunks.$inferSelect;

/** The most bytes of JSON in one part that joins smaller ones, and about the most in one page of a read. */
export const PART_BYTES = 1_000_000;
/** While a session runs, this many small parts of an agent session in a row are joined although they are not full yet. */
const LIVE_JOIN = 12;
/** A read that meets a join of the same parts reads the rows again, at most this many times in all. */
const READ_ATTEMPTS = 5;

export interface TranscriptPage {
  /** The agent's entries after the cursor that was given, in order. */
  entries: TranscriptEntry[];
  /** Where the next read starts; null when the agent has no entry yet. */
  cursor: string | null;
  /** True when entries after `cursor` are there already. */
  more: boolean;
  /** True while the session runs, so that more can come. */
  open: boolean;
}

interface Cursor {
  agentSessionId: string;
  line: number;
}

const CURSOR = /^([0-9A-Za-z-]{1,64}):(\d{1,10})$/;

export function parseCursor(text: string | null): Cursor | null | undefined {
  if (text === null || text === "") return null;
  const match = CURSOR.exec(text);
  return match === null
    ? undefined
    : { agentSessionId: match[1], line: Number(match[2]) };
}

/** The agent sessions of an agent in the order they began, each with its parts by line. */
function bySession(rows: readonly ChunkRow[]): ChunkRow[][] {
  const sessions = new Map<string, ChunkRow[]>();
  for (const row of rows) {
    sessions.set(row.agentSessionId, [
      ...(sessions.get(row.agentSessionId) ?? []),
      row,
    ]);
  }
  const began = (parts: readonly ChunkRow[]) =>
    Math.min(...parts.map((part) => part.firstAt.getTime()));
  return [...sessions.values()]
    .map((parts) => parts.toSorted((a, b) => a.fromLine - b.fromLine))
    .sort(
      (a, b) =>
        began(a) - began(b) ||
        a[0].agentSessionId.localeCompare(b[0].agentSessionId),
    );
}

/**
 * The runs of an agent session's parts to join into one part: parts in a
 * row up to `PART_BYTES` together. Once the session is over every run of
 * two or more is joined; while it runs, a run that is full or holds
 * `LIVE_JOIN` parts.
 */
export function partsToJoin(
  parts: readonly ChunkRow[],
  over: boolean,
): ChunkRow[][] {
  const runs: { parts: ChunkRow[]; bytes: number; full: boolean }[] = [];
  for (const part of parts) {
    const run = runs.at(-1);
    if (run !== undefined && run.bytes + part.bytes <= PART_BYTES) {
      run.parts.push(part);
      run.bytes += part.bytes;
    } else {
      if (run !== undefined) run.full = true;
      runs.push({ parts: [part], bytes: part.bytes, full: false });
    }
  }
  return runs
    .filter(
      (run) =>
        run.parts.length > 1 &&
        (over || run.full || run.parts.length >= LIVE_JOIN),
    )
    .map((run) => run.parts);
}

/** A blob was missing because a join took its row away after the rows were read. */
class StaleRows extends Error {
  constructor() {
    super("The agent's transcript kept changing while it was read.");
  }
}

/**
 * The entries of each row's blob. A blob lives as long as its row: it is
 * written before the row and deleted only after no row names it. So a blob
 * that is missing while its row is gone means that a join replaced the row
 * after `rows` were read (`StaleRows`, read the rows again); one missing
 * while its row is still there is lost, which is logged and gives nothing.
 */
async function readParts(
  db: FundDb,
  blobs: BlobStore,
  rows: readonly ChunkRow[],
): Promise<TranscriptEntry[][]> {
  const read = await Promise.all(rows.map((row) => blobs.get(row.pathname)));
  const missing = rows.filter((_, index) => read[index] === null);
  if (missing.length > 0) {
    const still = await db
      .select({ id: transcriptChunks.id })
      .from(transcriptChunks)
      .where(
        inArray(
          transcriptChunks.id,
          missing.map((row) => row.id),
        ),
      );
    if (still.length < missing.length) throw new StaleRows();
    for (const row of missing) {
      console.error(
        `A transcript part is missing from the blob store: ${row.pathname}`,
      );
    }
  }
  return read.map((gzipped) =>
    gzipped === null ? [] : decodeTranscript(gzipped),
  );
}

class AlreadyJoined extends Error {}

/** Deletes a blob that this write made, unless a row names it: after an error the write may still have been committed. */
export async function deleteUnnamed(
  db: FundDb,
  blobs: BlobStore,
  pathname: string,
): Promise<void> {
  const named = await db
    .select({ id: transcriptChunks.id })
    .from(transcriptChunks)
    .where(eq(transcriptChunks.pathname, pathname));
  if (named.length === 0) await blobs.delete([pathname]);
}

/**
 * Joins parts of one agent session into one. The joined blob is written to
 * a pathname of its own, and the transaction publishes it by putting its
 * row in place of the parts' rows, only when every one of them is still
 * there; then the parts' blobs are deleted. A join that loses to another
 * deletes only its own blob, and one that finds a part's blob missing
 * (another join took it, or it is lost) does nothing.
 */
async function join(
  db: FundDb,
  blobs: BlobStore,
  run: readonly ChunkRow[],
): Promise<void> {
  const read = await Promise.all(run.map((row) => blobs.get(row.pathname)));
  const found = read.filter((gzipped) => gzipped !== null);
  if (found.length < run.length) return;
  const parts = run.map((row, index) => ({
    ...row,
    entries: decodeTranscript(found[index]),
  }));
  const first = run[0];
  const { entries, toLine } = joinParts(parts, first.fromLine);
  const pathname = transcriptPathname(
    first.teamSessionId,
    first.agent,
    first.agentSessionId,
    first.fromLine,
    toLine,
  );
  const { gzipped, bytes } = encodeTranscript(entries);
  await blobs.put(pathname, gzipped);
  const ids = run.map((row) => row.id);
  try {
    await runTransaction(db, async (tx) => {
      const taken = await tx
        .delete(transcriptChunks)
        .where(inArray(transcriptChunks.id, ids))
        .returning({ id: transcriptChunks.id });
      if (taken.length !== ids.length) throw new AlreadyJoined();
      await tx.insert(transcriptChunks).values({
        teamSessionId: first.teamSessionId,
        agent: first.agent,
        agentSessionId: first.agentSessionId,
        fromLine: first.fromLine,
        toLine,
        pathname,
        bytes,
        firstAt: new Date(Math.min(...run.map((row) => row.firstAt.getTime()))),
        lastAt: new Date(Math.max(...run.map((row) => row.lastAt.getTime()))),
      });
    });
  } catch (error) {
    if (error instanceof AlreadyJoined) {
      await blobs.delete([pathname]);
      return;
    }
    await deleteUnnamed(db, blobs, pathname);
    throw error;
  }
  await blobs.delete(run.map((row) => row.pathname));
}

async function agentRows(db: FundDb, teamSessionId: string, agent: string) {
  return db
    .select()
    .from(transcriptChunks)
    .where(
      and(
        eq(transcriptChunks.teamSessionId, teamSessionId),
        eq(transcriptChunks.agent, agent),
      ),
    );
}

/**
 * A page of an agent's transcript in a session, from `after` on: its agent
 * sessions in the order they began, each in the order of its lines, up to
 * about `PART_BYTES` of entries. A read first joins the small parts that
 * are ready to join (`partsToJoin`), so that a session that is over costs
 * one blob read for each page; it reads the rows again when a join at the
 * same time replaced the ones it read. Null when there is no such session.
 */
export async function loadTranscript(
  db: FundDb,
  blobs: BlobStore,
  query: { teamSessionId: string; agent: string; after: Cursor | null },
): Promise<TranscriptPage | null> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await readPage(db, blobs, query);
    } catch (error) {
      if (!(error instanceof StaleRows) || attempt === READ_ATTEMPTS) {
        throw error;
      }
    }
  }
}

async function readPage(
  db: FundDb,
  blobs: BlobStore,
  {
    teamSessionId,
    agent,
    after,
  }: { teamSessionId: string; agent: string; after: Cursor | null },
): Promise<TranscriptPage | null> {
  const teamSession = (
    await db
      .select({ status: teamSessions.status })
      .from(teamSessions)
      .where(eq(teamSessions.id, teamSessionId))
  ).at(0);
  if (teamSession === undefined) return null;
  const open = teamSession.status === "open";

  let rows = await agentRows(db, teamSessionId, agent);
  const runs = bySession(rows).flatMap((parts) => partsToJoin(parts, !open));
  if (runs.length > 0) {
    for (const run of runs) await join(db, blobs, run);
    rows = await agentRows(db, teamSessionId, agent);
  }

  const sessions = bySession(rows);
  const at = sessions.findIndex(
    (parts) => parts[0].agentSessionId === after?.agentSessionId,
  );
  const ahead = sessions.flatMap((parts, index) =>
    index < at
      ? []
      : index === at
        ? parts
            .filter((part) => part.toLine > (after?.line ?? 0))
            .map((part) => ({ part, from: after?.line ?? 0 }))
        : parts.map((part) => ({ part, from: 0 })),
  );
  const page: typeof ahead = [];
  let bytes = 0;
  for (const item of ahead) {
    if (page.length > 0 && bytes + item.part.bytes > PART_BYTES) break;
    page.push(item);
    bytes += item.part.bytes;
  }
  const pageEntries = await readParts(
    db,
    blobs,
    page.map(({ part }) => part),
  );
  const read = page.map(({ part, from }, index) => ({
    ...part,
    from,
    entries: pageEntries[index],
  }));

  const entries: TranscriptEntry[] = [];
  let cursor: Cursor | null = after;
  for (let start = 0; start < read.length;) {
    const session = read[start].agentSessionId;
    let end = start;
    while (end < read.length && read[end].agentSessionId === session) end++;
    const joined = joinParts(read.slice(start, end), read[start].from);
    entries.push(...joined.entries);
    cursor = { agentSessionId: session, line: joined.toLine };
    start = end;
  }
  return {
    entries,
    cursor:
      cursor === null
        ? null
        : `${cursor.agentSessionId}:${String(cursor.line)}`,
    more: page.length < ahead.length,
    open,
  };
}
