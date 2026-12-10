import type { FundDb } from "#src/db/types.ts";
import { noLongerWithFund } from "../agents/load-team.ts";
import { reminders, agents } from "../fund-schema.ts";
import { ServerError, requireDay, requireText } from "../server-error.ts";
import type { Reminder } from "../types.ts";

/**
 * Creates a reminder with the text `body` for `agent`. It is due from
 * `dueOn` until an agent cancels it. An agent may remind itself or another
 * agent.
 */
export async function setReminder(
  db: FundDb,
  {
    agent,
    dueOn,
    body,
    createdBy,
    teamSessionId = null,
  }: {
    agent: string;
    dueOn: string;
    body: string;
    createdBy: string;
    teamSessionId?: string | null;
  },
): Promise<Reminder> {
  requireDay(dueOn, "due date");
  const text = requireText(body, "body");
  const known = await db.select().from(agents);
  const target = known.find((row) => row.id === agent);
  if (target === undefined) {
    throw new ServerError(
      404,
      "unknown_agent",
      `There is no agent with the id ${agent}. The ids are: ${known
        .filter((row) => row.dismissedAt === null)
        .map((row) => row.id)
        .join(", ")}.`,
    );
  }
  if (target.dismissedAt !== null) {
    throw new ServerError(
      409,
      "agent_dismissed",
      noLongerWithFund(target.name),
    );
  }
  const [row] = await db
    .insert(reminders)
    .values({
      agent,
      dueOn,
      body: text,
      createdBy,
      createdInTeamSessionId: teamSessionId,
      status: "pending",
    })
    .returning();
  return row;
}
