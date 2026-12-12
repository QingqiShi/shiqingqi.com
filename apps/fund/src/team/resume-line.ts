import { z } from "zod";
import type { interruptedMeeting } from "./interrupted-meeting.ts";
import type { Roster, TeamAgent } from "./roster.ts";
import type { ServerClient } from "./server-client.ts";
import {
  heardLine,
  hears,
  isSpeech,
  listOf,
  type MessageLogLine,
} from "./undelivered.ts";

/** Sent on the portfolio manager's first turn in a runner process that resumes a session. */
export const RESUME_LINE =
  "This session's work was interrupted earlier and is now resuming. The orders and the files show how far it got.";

/** Sent on the first turn of an agent that had worked in the session earlier, other than the portfolio manager, in a runner process that resumes a session. */
export function agentResumeLine(
  interrupted: ReturnType<typeof interruptedMeeting>,
): string {
  return interrupted === undefined
    ? RESUME_LINE
    : `${RESUME_LINE} The interruption cut a meeting short.`;
}

export const EARLIER_HEADING =
  "You do not remember the part of this session before the interruption. Here, in order, is what colleagues said to you in it and what you wrote:";

/**
 * What the agent knew of the session before the interruption. That is what
 * colleagues sent it or said at a meeting and that was delivered to it
 * (`delivered`), and what it wrote: its private messages, what it said at
 * a meeting, and the text at the end of each of its turns. For the
 * portfolio manager it also covers the ends of its meetings and the
 * analysts it hired and dismissed. The agent's new agent session has none
 * of this, no file that the agent can read holds it, and it is never
 * delivered again as new. Undefined when there is nothing to tell.
 */
export function earlierToday(
  lines: readonly MessageLogLine[],
  agent: TeamAgent,
  roster: Roster,
  delivered: ReadonlySet<number>,
): string | undefined {
  const nameOf = (id: string) => `the ${roster.nameOf(id)}`;
  const parts = lines.flatMap((line) => {
    if (line.agent !== agent.id) {
      return delivered.has(line.position) && hears(line, agent.id)
        ? [heardLine(line, agent.id, roster.nameOf)]
        : [];
    }
    if (line.kind === "private_message") {
      return [`You to ${listOf(line.toAgents.map(nameOf))}: ${line.body}`];
    }
    if (line.kind === "hired") {
      return line.toAgents.map((id) => `You hired ${nameOf(id)} (${id}).`);
    }
    if (line.kind === "dismissed") {
      return line.toAgents.map(
        (id) => `You dismissed ${nameOf(id)}: ${line.body}`,
      );
    }
    if (isSpeech(line)) return [`You at a meeting: ${line.body}`];
    if (line.kind === "meeting_end") return ["The meeting ended."];
    if (line.kind === "report") {
      return [
        `You at the end of a turn, as your report to ${listOf(line.toAgents.map(nameOf))}: ${line.body}`,
      ];
    }
    return line.kind === "note"
      ? [`You at the end of a turn: ${line.body}`]
      : [];
  });
  return parts.length === 0
    ? undefined
    : [EARLIER_HEADING, ...parts].join("\n\n");
}

/** `RESUME_LINE`, followed by what the interruption did to the PM's meeting, if it cut one short. */
export function resumeLine(
  interrupted: ReturnType<typeof interruptedMeeting>,
  roster: Roster,
): string {
  if (interrupted === undefined) return RESUME_LINE;
  const holder =
    interrupted.calledOn === undefined
      ? undefined
      : roster.find(interrupted.calledOn);
  return [
    RESUME_LINE,
    "The interruption cut your meeting short.",
    ...(holder === undefined
      ? []
      : [`You had called on the ${holder.name}, who had not yet spoken.`]),
  ].join(" ");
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
  proposed: z.array(workOrderSchema),
  cancelled: z.array(workOrderSchema),
  signedOff: z.array(
    workOrderSchema.extend({ verdict: z.enum(["approve", "veto"]) }),
  ),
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
 * proposed, the orders from earlier sessions that it cancelled, and the
 * orders it signed off, each with its status now, and the reminders it set
 * and cancelled. Undefined when it did none of these.
 */
export function sessionWorkNote(
  work: z.infer<typeof sessionWorkSchema>,
  roster: Roster,
): string | undefined {
  const terms = (order: z.infer<typeof workOrderSchema>) =>
    `${order.side}${order.quantity === undefined ? "" : ` ${String(order.quantity)}`} ${order.symbol} at a limit of $${String(order.limitPrice)} (${order.id})`;
  const lines = [
    ...work.proposed.map(
      (order) =>
        `- You proposed: ${terms(order)}; status now: ${order.status}.`,
    ),
    ...work.cancelled.map(
      (order) =>
        `- You cancelled, from an earlier session: ${terms(order)}; status now: ${order.status}.`,
    ),
    ...work.signedOff.map(
      (order) =>
        `- You ${order.verdict === "approve" ? "approved" : "vetoed"}: ${terms(order)}; status now: ${order.status}.`,
    ),
    ...work.remindersSet.map(
      (reminder) =>
        `- You set a reminder for the ${roster.nameOf(reminder.agent)}, due ${reminder.dueOn} (${reminder.id}${reminder.status === "cancelled" ? ", cancelled since" : ""}): ${reminder.body}`,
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
  roster: Roster,
): Promise<string | undefined> {
  return sessionWorkNote(
    sessionWorkSchema.parse(
      await server.must("session_work", { teamSessionId }, agent.id),
    ),
    roster,
  );
}
