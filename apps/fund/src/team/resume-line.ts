import { z } from "zod";
import { SERVER_SPEAKER, type MessageLogLine } from "./on-message-log-file.ts";
import type { Roster, TeamAgent } from "./roster.ts";
import type { ServerClient } from "./server-client.ts";

/** Sent on the portfolio manager's first turn in a runner process that resumes a session. */
export const RESUME_LINE =
  "This session's work was interrupted earlier and is now resuming. The orders and the files show how far it got.";

/** Sent after `RESUME_LINE` when the session began with the former team (`formerTeamWorked`). */
export const TEAM_CHANGED_LINE =
  "The team changed while this session was interrupted. You now run the fund alone, and an order goes to the trading desk once the server's checks pass. No colleague, meeting or sign-off from earlier in this session carries on.";

/**
 * True when an agent's entry in the message log was written by, or
 * addressed to, an agent that is not on the team now. The session then
 * began with the former team, which had a risk officer and analysts.
 */
export function formerTeamWorked(
  lines: readonly MessageLogLine[],
  roster: Pick<Roster, "has">,
): boolean {
  return lines.some(
    (line) =>
      line.agent !== SERVER_SPEAKER &&
      [line.agent, ...line.toAgents].some((id) => !roster.has(id)),
  );
}

export const EARLIER_HEADING =
  "You do not remember the part of this session before the interruption. Here, in order, is what you wrote at the end of each of your turns:";

/**
 * What the agent wrote at the end of each of its turns before the
 * interruption. The agent's new agent session has none of this, no file
 * that the agent can read holds it, and it is never delivered again as new.
 * Undefined when there is nothing to tell.
 */
export function earlierToday(
  lines: readonly MessageLogLine[],
  agent: TeamAgent,
): string | undefined {
  const parts = lines
    .filter(
      (line) =>
        line.agent === agent.id &&
        (line.kind === "note" || line.kind === "report"),
    )
    .map((line) => `- ${line.body}`);
  return parts.length === 0
    ? undefined
    : [EARLIER_HEADING, ...parts].join("\n\n");
}

const workOrderSchema = z.object({
  id: z.string(),
  symbol: z.string(),
  side: z.enum(["buy", "sell"]),
  // Left out until this session's ideal portfolio is written.
  quantity: z.number().optional(),
  limitPrice: z.number(),
  status: z.string(),
});

/** The answer of `session_work`: what the book shows an agent did in the session. */
export const sessionWorkSchema = z.object({
  placed: z.array(workOrderSchema),
  cancelled: z.array(workOrderSchema),
  remindersSet: z.array(
    z.object({
      id: z.string(),
      agent: z.string(),
      dueOn: z.string(),
      body: z.string(),
      status: z.enum(["pending", "cancelled"]),
    }),
  ),
  remindersCancelled: z.array(z.string()),
});

export const WORK_HEADING =
  "What the fund's book shows you did earlier in this session:";

/**
 * What the book shows the agent did before the interruption: the orders it
 * placed and the orders from earlier sessions that it cancelled, each with
 * its status now, and the reminders it set and cancelled. Undefined when it
 * did none of these.
 */
export function sessionWorkNote(
  work: z.infer<typeof sessionWorkSchema>,
): string | undefined {
  const terms = (order: z.infer<typeof workOrderSchema>) =>
    `${order.side}${order.quantity === undefined ? "" : ` ${String(order.quantity)}`} ${order.symbol} at a limit of $${String(order.limitPrice)} (${order.id})`;
  const lines = [
    ...work.placed.map(
      (order) => `- You placed: ${terms(order)}; status now: ${order.status}.`,
    ),
    ...work.cancelled.map(
      (order) =>
        `- You cancelled, from an earlier session: ${terms(order)}; status now: ${order.status}.`,
    ),
    ...work.remindersSet.map(
      (reminder) =>
        `- You set a reminder due ${reminder.dueOn} (${reminder.id}${reminder.status === "cancelled" ? ", cancelled since" : ""}): ${reminder.body}`,
    ),
    ...work.remindersCancelled.map(
      (body) => `- You cancelled a reminder: ${body}`,
    ),
  ];
  return lines.length === 0 ? undefined : [WORK_HEADING, ...lines].join("\n");
}

/** `sessionWorkNote` for the agent, with the work read from the server. */
export async function earlierWork(
  server: Pick<ServerClient, "must">,
  teamSessionId: string,
  agent: TeamAgent,
): Promise<string | undefined> {
  return sessionWorkNote(
    sessionWorkSchema.parse(
      await server.must("session_work", { teamSessionId }, agent.id),
    ),
  );
}
