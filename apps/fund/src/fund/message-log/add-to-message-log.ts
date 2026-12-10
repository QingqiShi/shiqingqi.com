import { runTransaction } from "@tuja/server-db/run-transaction";
import { inArray, isNull } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { noLongerWithFund } from "../agents/load-team.ts";
import { agents } from "../fund-schema.ts";
import { ServerError, requireText } from "../server-error.ts";
import { lockOpenTeamSession } from "../team-sessions/lock-team-session.ts";
import type { MessageLogEntry, Agent } from "../types.ts";
import { appendToMessageLog } from "./append-to-message-log.ts";

/** Adds what an agent said to the message log of an open team session. An entry is never changed or removed. */
export async function addToMessageLog(
  db: FundDb,
  {
    teamSessionId,
    agent,
    kind,
    toAgents = [],
    toEveryone = false,
    body,
  }: {
    teamSessionId: string;
    agent: Pick<Agent, "id">;
    kind: string;
    toAgents?: readonly string[];
    toEveryone?: boolean;
    body: string;
  },
): Promise<MessageLogEntry> {
  const line = {
    agent: agent.id,
    kind: requireText(kind, "kind (such as statement, said or reply)"),
    toAgents,
    toEveryone,
    body: requireText(body, "body"),
  };
  return runTransaction(db, async (tx) => {
    await lockOpenTeamSession(tx, teamSessionId);
    if (toAgents.length > 0) {
      const addressed = await tx
        .select()
        .from(agents)
        .where(inArray(agents.id, [...toAgents]));
      const gone = addressed.filter((row) => row.dismissedAt !== null);
      if (gone.length > 0) {
        throw new ServerError(
          409,
          "agent_dismissed",
          gone.map((row) => noLongerWithFund(row.name)).join(" "),
        );
      }
      const known = new Set(addressed.map((row) => row.id));
      const unknown = toAgents.filter((id) => !known.has(id));
      if (unknown.length > 0) {
        const ids = (
          await tx
            .select({ id: agents.id })
            .from(agents)
            .where(isNull(agents.dismissedAt))
        ).map((row) => row.id);
        throw new ServerError(
          404,
          "unknown_agent",
          `There is no agent with the id ${unknown.join(", ")}. The ids are: ${ids.join(", ")}.`,
        );
      }
    }
    return appendToMessageLog(tx, teamSessionId, line);
  });
}
