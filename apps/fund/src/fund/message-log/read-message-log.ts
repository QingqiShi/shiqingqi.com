import { and, asc, eq, gt, inArray } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { teamSessions, messageLogEntries, agents } from "../fund-schema.ts";
import { ServerError } from "../server-error.ts";
import { loadSessionKey } from "../team-sessions/session-keys.ts";
import type { TeamSession, MessageLogEntry, Agent } from "../types.ts";

/** A session's message log in order, or only its entries after the position `after`, with the agents that the entries name. */
export async function readMessageLog(
  db: FundDb,
  { teamSessionId, after }: { teamSessionId: string; after?: number },
): Promise<{
  teamSession: Pick<
    TeamSession,
    "id" | "date" | "status" | "minutes" | "openedAt"
  > & {
    key: string;
  };
  entries: MessageLogEntry[];
  agents: Pick<Agent, "id" | "role" | "name">[];
}> {
  const row = (
    await db
      .select({
        id: teamSessions.id,
        date: teamSessions.date,
        status: teamSessions.status,
        minutes: teamSessions.minutes,
        openedAt: teamSessions.openedAt,
      })
      .from(teamSessions)
      .where(eq(teamSessions.id, teamSessionId))
  ).at(0);
  if (!row) {
    throw new ServerError(
      404,
      "unknown_team_session",
      "There is no session with this id. list_team_sessions gives the ids.",
    );
  }
  const teamSession = { ...row, key: await loadSessionKey(db, row) };
  const entries = await messageLogEntriesOf(db, teamSession.id, after);
  const named = [
    ...new Set(entries.flatMap((entry) => [entry.agent, ...entry.toAgents])),
  ];
  const agentsNamed =
    named.length === 0
      ? []
      : await db
          .select({ id: agents.id, role: agents.role, name: agents.name })
          .from(agents)
          .where(inArray(agents.id, named))
          .orderBy(asc(agents.createdAt), asc(agents.id));
  return { teamSession, entries, agents: agentsNamed };
}

/** A session's message log entries in order. When `after` is given, only the entries after that position. */
export function messageLogEntriesOf(
  db: FundDb,
  teamSessionId: string,
  after = 0,
): Promise<MessageLogEntry[]> {
  return db
    .select()
    .from(messageLogEntries)
    .where(
      and(
        eq(messageLogEntries.teamSessionId, teamSessionId),
        gt(messageLogEntries.position, after),
      ),
    )
    .orderBy(asc(messageLogEntries.position));
}
