import type { FundDb } from "#src/db/types.ts";
import type { TeamExpenseEntry } from "../runner/runner-tool-inputs.ts";
import { listTeamSessions } from "../team-sessions/list-team-sessions.ts";
import { teamExpenses } from "./team-expenses-schema.ts";

/**
 * Books each entry once, by its team session key, runner process and agent.
 * An entry that is already booked stays as it is, so the runner can send
 * every entry each time. An entry of a team session that this server does
 * not know is not booked: its key is returned in `unknownTeamSessions`.
 */
export async function recordTeamExpenses(
  db: FundDb,
  entries: readonly TeamExpenseEntry[],
): Promise<{ booked: number; unknownTeamSessions: string[] }> {
  const sessionOf = new Map(
    (await listTeamSessions(db)).map((session) => [session.key, session]),
  );
  const unknown = new Set<string>();
  const values = entries.flatMap((entry) => {
    const session = sessionOf.get(entry.teamSession);
    if (session === undefined) {
      unknown.add(entry.teamSession);
      return [];
    }
    return [
      {
        teamSessionId: session.id,
        date: session.date,
        processIndex: entry.process,
        agentId: entry.agent,
        amountUsd: entry.usd,
        dedupeKey: `${entry.teamSession}#${String(entry.process)}:${entry.agent}`,
      },
    ];
  });
  const booked =
    values.length === 0
      ? []
      : await db
          .insert(teamExpenses)
          .values(values)
          .onConflictDoNothing({ target: teamExpenses.dedupeKey })
          .returning({ id: teamExpenses.id });
  return { booked: booked.length, unknownTeamSessions: [...unknown] };
}
