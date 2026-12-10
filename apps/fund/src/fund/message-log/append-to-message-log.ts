import { eq, max } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { messageLogEntries } from "../fund-schema.ts";
import type { MessageLogEntry } from "../types.ts";

/** The speaker of an entry that the server writes. */
export const SERVER_SPEAKER = "server";

export interface MessageLogLine {
  agent: string;
  kind: string;
  toAgents?: readonly string[];
  toEveryone?: boolean;
  body: string;
}

/**
 * Adds an entry at the end of a team session's message log. The caller holds
 * the lock on the team session's row, so two entries never get the same
 * position.
 */
export async function appendToMessageLog(
  tx: FundDb,
  teamSessionId: string,
  line: MessageLogLine,
): Promise<MessageLogEntry> {
  const last = (
    await tx
      .select({ position: max(messageLogEntries.position) })
      .from(messageLogEntries)
      .where(eq(messageLogEntries.teamSessionId, teamSessionId))
  ).at(0);
  const [row] = await tx
    .insert(messageLogEntries)
    .values({
      teamSessionId,
      position: (last?.position ?? 0) + 1,
      agent: line.agent,
      kind: line.kind,
      toAgents: [...(line.toAgents ?? [])],
      toEveryone: line.toEveryone ?? false,
      body: line.body,
    })
    .returning();
  return row;
}
