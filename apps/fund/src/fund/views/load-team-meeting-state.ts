import { and, asc, eq, gte, inArray, max, sql } from "drizzle-orm";
import "server-only";
import type { FundDb } from "#src/db/types.ts";
import { fundBlobStore } from "../blobs/fund-blob-store.ts";
import { messageLogEntries } from "../fund-schema.ts";
import {
  meetingStateOf,
  PROCESS_BOUNDARIES,
  type MeetingState,
} from "../message-log/meeting-state-of.ts";
import {
  loadLiveEvents,
  type LiveEvents,
} from "../runner-events/load-live-events.ts";
import {
  loadOrdersStamp,
  loadReplayAgents,
  type ReplayAgent,
} from "./load-live-message-log.ts";

/** The team and its meeting state, as the manager's page shows them while a team session runs. */
export interface TeamMeetingState {
  /** Every agent, oldest first. */
  agents: ReplayAgent[];
  /** The meeting state after the last entry. */
  meetingState: MeetingState;
  /** The position of the last entry that `meetingState` counts. */
  after: number;
  /** The stamp of the team session's orders. */
  orders: string;
  events: LiveEvents | null;
}

/**
 * The entries that the meeting state needs: every entry since the last start
 * or end of a runner process. It is one statement, so the meeting state and
 * the position agree while the team session runs.
 */
function meetingStateEntries(db: FundDb, teamSessionId: string) {
  const lastBoundary = db
    .select({ position: max(messageLogEntries.position) })
    .from(messageLogEntries)
    .where(
      and(
        eq(messageLogEntries.teamSessionId, teamSessionId),
        inArray(messageLogEntries.kind, PROCESS_BOUNDARIES),
      ),
    );
  return db
    .select({
      position: messageLogEntries.position,
      agent: messageLogEntries.agent,
      kind: messageLogEntries.kind,
      toAgents: messageLogEntries.toAgents,
    })
    .from(messageLogEntries)
    .where(
      and(
        eq(messageLogEntries.teamSessionId, teamSessionId),
        gte(messageLogEntries.position, sql`coalesce((${lastBoundary}), 0)`),
      ),
    )
    .orderBy(asc(messageLogEntries.position));
}

/** The meeting state of a team session that is open. */
export async function loadTeamMeetingState(
  db: FundDb,
  teamSessionId: string,
): Promise<TeamMeetingState> {
  const [agents, entries, stamp, events] = await Promise.all([
    loadReplayAgents(db),
    meetingStateEntries(db, teamSessionId),
    loadOrdersStamp(db, teamSessionId),
    loadLiveEvents(fundBlobStore(), teamSessionId),
  ]);
  return {
    agents,
    meetingState: meetingStateOf(
      entries,
      agents.find((agent) => agent.role === "pm")?.id,
    ),
    after: entries.at(-1)?.position ?? 0,
    orders: stamp,
    events,
  };
}
