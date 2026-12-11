import { and, asc, count, eq, gte, inArray, max, or, sql } from "drizzle-orm";
import "server-only";
import type { FundDb } from "#src/db/types.ts";
import { fundBlobStore } from "../blobs/fund-blob-store.ts";
import { orders, messageLogEntries } from "../fund-schema.ts";
import {
  meetingStateOf,
  PROCESS_BOUNDARIES,
  type MeetingState,
} from "../message-log/meeting-state-of.ts";
import {
  loadLiveEvents,
  type LiveEvents,
} from "../runner-events/load-live-events.ts";
import type { TeamSession } from "../types.ts";
import {
  loadOrdersStamp,
  loadReplayAgents,
  type ReplayAgent,
} from "./load-live-message-log.ts";

/** The team and its meeting state, as the Desk shows them for the latest team session. */
export interface TeamMeetingState {
  /** Every agent, oldest first. */
  agents: ReplayAgent[];
  /** The meeting state after the last entry. */
  meetingState: MeetingState;
  /** How many meetings the portfolio manager has held in the team session. */
  meetings: number;
  /** How many orders were proposed in the team session. */
  orders: number;
  /** Null when the team session is over. */
  live: {
    /** The position of the last entry that `meetingState` and `meetings` count. */
    after: number;
    /** The stamp of the team session's orders. */
    orders: string;
    events: LiveEvents | null;
  } | null;
}

/**
 * The entries that the Desk's meeting state needs: the meeting starts, and
 * every entry since the last start or end of a runner process. It is one
 * statement, so the meeting state, the count and the position agree while the
 * team session runs.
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
        or(
          eq(messageLogEntries.kind, "meeting_start"),
          gte(messageLogEntries.position, sql`coalesce((${lastBoundary}), 0)`),
        ),
      ),
    )
    .orderBy(asc(messageLogEntries.position));
}

export async function loadTeamMeetingState(
  db: FundDb,
  session: Pick<TeamSession, "id" | "status">,
): Promise<TeamMeetingState> {
  const isLive = session.status === "open";
  const [agents, entries, proposed, stamp, events] = await Promise.all([
    loadReplayAgents(db),
    meetingStateEntries(db, session.id),
    db
      .select({ n: count() })
      .from(orders)
      .where(eq(orders.teamSessionId, session.id)),
    isLive ? loadOrdersStamp(db, session.id) : "",
    isLive ? loadLiveEvents(fundBlobStore(), session.id) : null,
  ]);
  return {
    agents,
    meetingState: meetingStateOf(
      entries,
      agents.find((agent) => agent.role === "pm")?.id,
    ),
    meetings: entries.filter((entry) => entry.kind === "meeting_start").length,
    orders: proposed.at(0)?.n ?? 0,
    live: isLive
      ? { after: entries.at(-1)?.position ?? 0, orders: stamp, events }
      : null,
  };
}
