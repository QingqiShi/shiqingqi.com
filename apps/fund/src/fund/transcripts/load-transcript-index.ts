import { eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import type { BlobStore } from "../blobs/types.ts";
import { teamSessions } from "../fund-schema.ts";
import type { IndexedSegment } from "../streams/segment-name.ts";
import { listStreams } from "../streams/write-segment.ts";

export interface TranscriptIndex {
  /** True while the session runs, because more entries can still arrive. */
  open: boolean;
  /** The agent's agent sessions in the order they began, each with its segments in line order. */
  agentSessions: { id: string; segments: IndexedSegment[] }[];
}

/** The segments of an agent's transcript streams in a team session. Null when the team session does not exist. */
export async function loadTranscriptIndex(
  db: FundDb,
  blobs: BlobStore,
  { teamSessionId, agent }: { teamSessionId: string; agent: string },
): Promise<TranscriptIndex | null> {
  const [teamSession, streams] = await Promise.all([
    db
      .select({ status: teamSessions.status })
      .from(teamSessions)
      .where(eq(teamSessions.id, teamSessionId))
      .then((rows) => rows.at(0)),
    listStreams(blobs, `transcripts/${teamSessionId}/${agent}/`),
  ]);
  if (teamSession === undefined) return null;
  const agentSessions = [...streams]
    .filter(([, segments]) => segments.length > 0)
    .map(([id, segments]) => ({ id, segments }))
    .sort(
      (a, b) =>
        a.segments[0].firstAt - b.segments[0].firstAt ||
        a.id.localeCompare(b.id),
    );
  return { open: teamSession.status === "open", agentSessions };
}
