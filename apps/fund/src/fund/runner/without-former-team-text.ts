import { eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { teamSessions } from "../fund-schema.ts";
import { ServerError } from "../server-error.ts";
import type { Order, TeamSession, TradeLogEntry } from "../types.ts";

/** The text that the writer of an order gave it, or gave it when it ended. */
type OrderText = "rationale" | "unfilledPlan" | "cancelReason" | "statusNote";

/** An order as an agent reads it: without the text of the former team, and without the mark. */
export function withoutFormerTeamText<
  T extends Pick<Order, OrderText | "archived">,
>(order: T): Omit<T, OrderText | "archived"> & Partial<Pick<T, OrderText>> {
  const {
    archived,
    rationale,
    unfilledPlan,
    cancelReason,
    statusNote,
    ...rest
  } = order;
  return archived
    ? rest
    : {
        ...rest,
        ...(rationale === null ? {} : { rationale }),
        unfilledPlan,
        cancelReason,
        statusNote,
      };
}

/** A trade log line as an agent reads it: without a rationale of the former team, and without the mark. */
export function lineWithoutFormerTeamText<
  T extends Pick<TradeLogEntry, "rationale" | "archived">,
>(line: T): Omit<T, "rationale" | "archived"> & Partial<Pick<T, "rationale">> {
  const { archived, rationale, ...rest } = line;
  return archived ? rest : { ...rest, rationale };
}

/** The sessions that an agent may read: those since the former team, without the mark. */
export function teamSessionsSinceFormerTeam<
  T extends Pick<TeamSession, "archived">,
>(sessions: readonly T[]): Omit<T, "archived">[] {
  return sessions.flatMap(({ archived, ...session }) =>
    archived ? [] : [session],
  );
}

/** Throws the same answer as for an unknown session when the session is the former team's, so that no agent reads it. */
export async function requireSinceFormerTeam(
  db: FundDb,
  teamSessionId: string,
): Promise<void> {
  const row = (
    await db
      .select({ archived: teamSessions.archived })
      .from(teamSessions)
      .where(eq(teamSessions.id, teamSessionId))
  ).at(0);
  if (row?.archived === true) {
    throw new ServerError(
      404,
      "unknown_team_session",
      "There is no session with this id. list_team_sessions gives the ids.",
    );
  }
}
