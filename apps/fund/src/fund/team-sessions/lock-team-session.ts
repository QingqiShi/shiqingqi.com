import { eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { teamSessions } from "../fund-schema.ts";
import { ServerError } from "../server-error.ts";
import type { TeamSession } from "../types.ts";

/** Locks the team session's row until the transaction ends, so that changes to the team session run one at a time. */
export async function lockTeamSession(
  tx: FundDb,
  teamSessionId: string,
): Promise<TeamSession> {
  const teamSession = (
    await tx
      .select()
      .from(teamSessions)
      .where(eq(teamSessions.id, teamSessionId))
      .for("update")
  ).at(0);
  if (!teamSession) {
    throw new ServerError(
      404,
      "unknown_team_session",
      "There is no team session with this id. Use the id that open_team_session returned.",
    );
  }
  return teamSession;
}

export function notOpenMessage(teamSession: Pick<TeamSession, "status">) {
  switch (teamSession.status) {
    case "interrupted":
      return "This session was interrupted and is not running.";
    case "closed":
      return "This session has ended. The next start begins a new one.";
    case "open":
      return "This session is open.";
  }
}

/** Locks the team session's row, and throws when the team session is not open. */
export async function lockOpenTeamSession(
  tx: FundDb,
  teamSessionId: string,
): Promise<TeamSession> {
  const teamSession = await lockTeamSession(tx, teamSessionId);
  if (teamSession.status !== "open") {
    throw new ServerError(
      409,
      "team_session_not_open",
      notOpenMessage(teamSession),
    );
  }
  return teamSession;
}
