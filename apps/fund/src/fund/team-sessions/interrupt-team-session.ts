import { runTransaction } from "@tuja/server-db/run-transaction";
import { eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { teamSessions } from "../fund-schema.ts";
import {
  appendToMessageLog,
  SERVER_SPEAKER,
} from "../message-log/append-to-message-log.ts";
import {
  recordUnsolved,
  type UnsolvedAgent,
} from "../message-log/unsolved-at-end.ts";
import type { TeamSession } from "../types.ts";
import { lockOpenTeamSession } from "./lock-team-session.ts";

/**
 * Interrupts an open session. Orders that the risk officer approved stay
 * open, and proposals without a sign-off stay proposed. A start by hand
 * resumes the session. Adds `note` to the message log, then each agent in
 * `unsolved`, the way a close does.
 */
export async function interruptTeamSession(
  db: FundDb,
  teamSessionId: string,
  note: string,
  {
    unsolved = [],
    now = new Date(),
  }: { unsolved?: readonly UnsolvedAgent[]; now?: Date } = {},
): Promise<Pick<TeamSession, "id" | "date" | "status">> {
  const reason = note.trim() === "" ? "Interrupted." : note.trim();
  return runTransaction(db, async (tx) => {
    await lockOpenTeamSession(tx, teamSessionId);
    const [teamSession] = await tx
      .update(teamSessions)
      .set({ status: "interrupted", updatedAt: now })
      .where(eq(teamSessions.id, teamSessionId))
      .returning();
    await appendToMessageLog(tx, teamSessionId, {
      agent: SERVER_SPEAKER,
      kind: "interrupted",
      body: reason,
    });
    await recordUnsolved(tx, teamSessionId, unsolved);
    return {
      id: teamSession.id,
      date: teamSession.date,
      status: teamSession.status,
    };
  });
}
