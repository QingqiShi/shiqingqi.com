import { eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { requirePm } from "../agents/require-pm.ts";
import { teamSessions } from "../fund-schema.ts";
import { requireText } from "../server-error.ts";
import type { Agent } from "../types.ts";
import { lockOpenTeamSession } from "./lock-team-session.ts";

/** Stores the summary of an open team session, in place of the one that it had. */
export async function writeSummary(
  db: FundDb,
  {
    writer,
    teamSessionId,
    text,
  }: {
    writer: Pick<Agent, "id" | "role">;
    teamSessionId: string;
    text: string;
  },
): Promise<{ teamSessionId: string; reworded: boolean }> {
  requirePm(writer, "write the summary of a session");
  const minutes = requireText(text, "text");
  const { minutes: last } = await lockOpenTeamSession(db, teamSessionId);
  await db
    .update(teamSessions)
    .set({ minutes })
    .where(eq(teamSessions.id, teamSessionId));
  return { teamSessionId, reworded: last !== null };
}
