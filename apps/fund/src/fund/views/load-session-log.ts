import "server-only";
import type { FundDb } from "#src/db/types.ts";
import { readMessageLog } from "../message-log/read-message-log.ts";
import { ServerError } from "../server-error.ts";
import type { TeamSession } from "../types.ts";
import { messageLogLine, type MessageLogLine } from "./load-team-session.ts";

/** A team session with its message log in order, as the replay shows it. Null when there is no such team session. */
export async function loadSessionLog(
  db: FundDb,
  teamSessionId: string,
): Promise<{
  teamSession: Pick<TeamSession, "id" | "date" | "status" | "openedAt">;
  messageLog: MessageLogLine[];
} | null> {
  try {
    const { teamSession, entries } = await readMessageLog(db, {
      teamSessionId,
    });
    return { teamSession, messageLog: entries.map(messageLogLine) };
  } catch (error) {
    if (error instanceof ServerError) return null;
    throw error;
  }
}
