import { asc, eq, sql } from "drizzle-orm";
import "server-only";
import type { FundDb } from "#src/db/types.ts";
import {
  teamSessions,
  orders,
  messageLogEntries,
  agents,
} from "../fund-schema.ts";
import { messageLogEntriesOf } from "../message-log/read-message-log.ts";
import type { TeamSession, Agent } from "../types.ts";
import {
  liveActivityColumns,
  liveActivityOf,
  type LiveActivity,
} from "./load-live-activity.ts";
import { messageLogLine, type MessageLogLine } from "./load-team-session.ts";

/** An agent as the room of a live team session draws it. */
export type RoomAgent = Pick<Agent, "id" | "role" | "name"> & {
  dismissed: boolean;
};

/** An agent as a replay draws it, with the times it joined and was dismissed. */
export type ReplayAgent = RoomAgent & {
  /** ISO instants. */
  createdAt: string;
  dismissedAt: string | null;
};

/** What a live team session page polls for: the team session's status, the entries after a position, the current team, and who is working. */
export interface LiveMessageLog {
  status: TeamSession["status"];
  messageLog: MessageLogLine[];
  /** Null when the team still matches the stamp that the poll sent. */
  agents: ReplayAgent[] | null;
  /** The stamp of the team, for the next poll to send. */
  agentsStamp: string;
  /** Changes whenever an order of the team session is proposed, signed, cancelled or filled. */
  orders: string;
  /** Null when the team session's runner reports no runner events. */
  activity: LiveActivity | null;
}

/** Every agent, oldest first, with when it joined and when it was dismissed. */
export async function loadReplayAgents(db: FundDb): Promise<ReplayAgent[]> {
  const rows = await db
    .select({
      id: agents.id,
      role: agents.role,
      name: agents.name,
      createdAt: agents.createdAt,
      dismissedAt: agents.dismissedAt,
    })
    .from(agents)
    .orderBy(asc(agents.createdAt), asc(agents.id));
  return rows.map((row) => ({
    ...row,
    dismissed: row.dismissedAt !== null,
    createdAt: row.createdAt.toISOString(),
    dismissedAt: row.dismissedAt?.toISOString() ?? null,
  }));
}

/** A hash of the orders proposed or cancelled in the team session, each with its status. */
function ordersStampColumn(teamSessionId: string) {
  return sql<string>`(
    select md5(coalesce(string_agg(${orders.id}::text || ':' || ${orders.status}, ',' order by ${orders.id}), ''))
    from ${orders}
    where ${orders.teamSessionId} = ${teamSessionId} or ${orders.cancelInTeamSessionId} = ${teamSessionId}
  )`;
}

/** A hash that changes when an agent joins or is dismissed, or its name or role changes. */
const agentsStampColumn = sql<string>`(
  select md5(coalesce(string_agg(${agents.id} || ':' || ${agents.role} || ':' || ${agents.name} || ':' || coalesce(${agents.dismissedAt}::text, ''), ',' order by ${agents.createdAt}, ${agents.id}), ''))
  from ${agents}
)`;

/** The stamp of the team session's orders. It changes whenever one of them is proposed, signed, cancelled or filled. */
export async function loadOrdersStamp(
  db: FundDb,
  teamSessionId: string,
): Promise<string> {
  const row = (
    await db
      .select({ stamp: ordersStampColumn(teamSessionId) })
      .from(teamSessions)
      .where(eq(teamSessions.id, teamSessionId))
  ).at(0);
  return row?.stamp ?? "";
}

/**
 * Returns the team session's status, its entries after the position `after`,
 * the stamp of its orders, and who is working. They come from one query when
 * there is no new entry. The agents are returned only when they changed since
 * `agentsStampSeen`, the stamp that the previous poll received. Null when
 * there is no such team session.
 */
export async function loadLiveMessageLog(
  db: FundDb,
  teamSessionId: string,
  after: number,
  agentsStampSeen?: string,
): Promise<LiveMessageLog | null> {
  const now = (
    await db
      .select({
        status: teamSessions.status,
        last: sql<number>`(
          select coalesce(max(${messageLogEntries.position}), 0)
          from ${messageLogEntries}
          where ${messageLogEntries.teamSessionId} = ${teamSessionId}
        )`,
        orders: ordersStampColumn(teamSessionId),
        agents: agentsStampColumn,
        ...liveActivityColumns(teamSessionId),
      })
      .from(teamSessions)
      .where(eq(teamSessions.id, teamSessionId))
  ).at(0);
  if (now === undefined) return null;
  const [entries, roomAgents] = await Promise.all([
    now.last > after ? messageLogEntriesOf(db, teamSessionId, after) : [],
    now.agents === agentsStampSeen ? null : loadReplayAgents(db),
  ]);
  return {
    status: now.status,
    messageLog: entries.map(messageLogLine),
    agents: roomAgents,
    agentsStamp: now.agents,
    orders: now.orders,
    activity: liveActivityOf(now),
  };
}
