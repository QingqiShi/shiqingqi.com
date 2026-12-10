import { eq, sql } from "drizzle-orm";
import "server-only";
import type { FundDb } from "#src/db/types.ts";
import { teamSessions } from "../fund-schema.ts";
import {
  agentContextOf,
  type AgentContext,
} from "../runner-events/agent-context-of.ts";
import { runnerEvents } from "../runner-events/runner-events-schema.ts";

/** An agent in a turn, with the tool it called last in that turn. */
export interface WorkingAgent {
  agent: string;
  tool: string | null;
}

/** What the runner events say a team session is doing now. */
export interface LiveActivity {
  /** The seconds since the server last received a runner event of the team session. */
  quietFor: number;
  /** The agents that are in a turn, in the runner process that reported last. */
  working: WorkingAgent[];
  /** How full each agent's context window is, as the runner process that reported last reported it, by agent. An agent that has not responded in that runner process has none. */
  contexts: Record<string, AgentContext>;
}

const latestProcess = (teamSessionId: string) => sql`(
  select max(latest.process_started_at) from runner_events latest
  where latest.team_session_id = ${teamSessionId}
)`;

/** The columns that say who is working in the team session. `liveActivityOf` reads them. */
export function liveActivityColumns(teamSessionId: string) {
  return {
    quietFor: sql<string | null>`(
      select extract(epoch from now() - max(${runnerEvents.receivedAt}))
      from ${runnerEvents}
      where ${runnerEvents.teamSessionId} = ${teamSessionId}
    )`,
    working: sql<WorkingAgent[]>`(
      select coalesce(
        json_agg(
          json_build_object(
            'agent', turns.agent,
            'tool', case when turns.tool_line > turns.started then turns.tool end
          )
          order by turns.agent
        ),
        '[]'::json
      )
      from (
        select
          agent,
          coalesce(max(line) filter (where event = 'turn_start'), -1) as started,
          coalesce(max(line) filter (where event = 'turn_end'), -1) as ended,
          coalesce(max(line) filter (where event = 'tool'), -1) as tool_line,
          (array_agg(fields ->> 'name' order by line desc) filter (where event = 'tool'))[1] as tool
        from runner_events
        where team_session_id = ${teamSessionId}
          and agent is not null
          and process_started_at = ${latestProcess(teamSessionId)}
        group by agent
      ) turns
      where turns.started > turns.ended
    )`,
    contexts: sql<Record<string, unknown>>`(
      select coalesce(json_object_agg(latest.agent, latest.fields), '{}'::json)
      from (
        select distinct on (agent) agent, fields
        from runner_events
        where team_session_id = ${teamSessionId}
          and event = 'context'
          and agent is not null
          and process_started_at = ${latestProcess(teamSessionId)}
        order by agent, line desc
      ) latest
    )`,
  };
}

/** Who is working, from the columns of `liveActivityColumns`. Null when the team session's runner reported no runner events. */
export function liveActivityOf({
  quietFor,
  working,
  contexts,
}: {
  quietFor: string | null;
  working: WorkingAgent[];
  contexts: Record<string, unknown>;
}): LiveActivity | null {
  if (quietFor === null) return null;
  return {
    quietFor: Math.max(0, Math.round(Number(quietFor))),
    working,
    contexts: Object.fromEntries(
      Object.entries(contexts).flatMap(([agent, fields]) => {
        const context = agentContextOf(fields);
        return context === undefined ? [] : [[agent, context]];
      }),
    ),
  };
}

/** Who is working in the team session, from the runner events that its runner reported. Null when it reported none. */
export async function loadLiveActivity(
  db: FundDb,
  teamSessionId: string,
): Promise<LiveActivity | null> {
  const row = (
    await db
      .select(liveActivityColumns(teamSessionId))
      .from(teamSessions)
      .where(eq(teamSessions.id, teamSessionId))
  ).at(0);
  return row === undefined ? null : liveActivityOf(row);
}
