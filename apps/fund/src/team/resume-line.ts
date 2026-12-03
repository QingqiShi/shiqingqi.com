import { z } from "zod";
import type { cutOffMeeting } from "./cut-off-meeting.ts";
import type { PlatformClient } from "./platform-client.ts";
import type { Roster, TeamSeat } from "./roster.ts";
import {
  heardLine,
  hears,
  isSpeech,
  listOf,
  type RecordLine,
} from "./unheard.ts";

/** On the portfolio manager's first turn of a run that carries a session on. */
export const RESUME_LINE =
  "This session's work was interrupted earlier and is now carrying on. The orders and the files show how far it got.";

/** On the first turn of a carried-on run of a seat other than the portfolio manager that had worked in the session. */
export function seatResumeLine(
  cutOff: ReturnType<typeof cutOffMeeting>,
): string {
  return cutOff === undefined
    ? RESUME_LINE
    : `${RESUME_LINE} The interruption cut a meeting short.`;
}

export const EARLIER_HEADING =
  "You do not remember the part of this session before the interruption. What colleagues said to you in it and what you wrote, in order:";

/**
 * The part of the session before the interruption, as the seat knew it:
 * what it was shown (`shown`) of what colleagues sent it and said at a
 * meeting, and what it wrote: its messages, what it said at a meeting, the
 * text at the end of each of its turns, and for the portfolio manager the
 * ends of its meetings and who it hired and let go. The seat's new agent session has none of it, no
 * file that the seat can read holds it, and none of it comes again as new.
 * Undefined when there is nothing.
 */
export function earlierToday(
  lines: readonly RecordLine[],
  seat: TeamSeat,
  roster: Roster,
  shown: ReadonlySet<number>,
): string | undefined {
  const nameOf = (id: string) => `the ${roster.nameOf(id)}`;
  const parts = lines.flatMap((line) => {
    if (line.seat !== seat.id) {
      return shown.has(line.position) && hears(line, seat.id)
        ? [heardLine(line, seat.id, roster.nameOf)]
        : [];
    }
    if (line.kind === "message") {
      return [`You to ${listOf(line.toSeats.map(nameOf))}: ${line.body}`];
    }
    if (line.kind === "hired") {
      return line.toSeats.map((id) => `You hired ${nameOf(id)} (${id}).`);
    }
    if (line.kind === "dismissed") {
      return line.toSeats.map((id) => `You let ${nameOf(id)} go: ${line.body}`);
    }
    if (isSpeech(line)) return [`You at a meeting: ${line.body}`];
    if (line.kind === "meeting_end") return ["The meeting ended."];
    if (line.kind === "report") {
      return [
        `You at the end of a turn, as your report to ${listOf(line.toSeats.map(nameOf))}: ${line.body}`,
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

/** `RESUME_LINE`, and the meeting that the interruption ended, if it ended one. */
export function resumeLine(
  cutOff: ReturnType<typeof cutOffMeeting>,
  roster: Roster,
): string {
  if (cutOff === undefined) return RESUME_LINE;
  const holder =
    cutOff.floor === undefined ? undefined : roster.find(cutOff.floor);
  return [
    RESUME_LINE,
    "The interruption cut your meeting short.",
    ...(holder === undefined
      ? []
      : [`The ${holder.name} had the floor and had not yet spoken.`]),
  ].join(" ");
}

const workOrderSchema = z.object({
  id: z.string(),
  symbol: z.string(),
  side: z.enum(["buy", "sell"]),
  quantity: z.number(),
  limitPrice: z.number(),
  status: z.string(),
});

/** What `session_work` gives: what the book shows that a seat did in the session. */
export const sessionWorkSchema = z.object({
  proposed: z.array(workOrderSchema),
  cancelled: z.array(workOrderSchema),
  signedOff: z.array(
    workOrderSchema.extend({ verdict: z.enum(["approve", "veto"]) }),
  ),
  remindersSet: z.array(
    z.object({
      id: z.string(),
      seat: z.string(),
      dueOn: z.string(),
      body: z.string(),
      status: z.enum(["pending", "cancelled"]),
    }),
  ),
  remindersCancelled: z.array(z.string()),
});

export const WORK_HEADING =
  "What the fund's records show you did earlier in this session:";

/**
 * What the book shows that the seat did before the interruption: the
 * orders it proposed, cancelled from earlier sessions and signed off,
 * with their status now, and the
 * reminders it set and cancelled. Undefined when it did none of these.
 */
export function sessionWorkNote(
  work: z.infer<typeof sessionWorkSchema>,
  roster: Roster,
): string | undefined {
  const terms = (order: z.infer<typeof workOrderSchema>) =>
    `${order.side} ${String(order.quantity)} ${order.symbol} at a limit of $${String(order.limitPrice)} (${order.id})`;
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
        `- You set a reminder for the ${roster.nameOf(reminder.seat)}, due ${reminder.dueOn} (${reminder.id}${reminder.status === "cancelled" ? ", cancelled since" : ""}): ${reminder.body}`,
    ),
    ...work.remindersCancelled.map(
      (body) => `- You cancelled a reminder: ${body}`,
    ),
  ];
  return lines.length === 0 ? undefined : [WORK_HEADING, ...lines].join("\n");
}

/** `sessionWorkNote` of the seat, read from the platform. */
export async function earlierWork(
  platform: Pick<PlatformClient, "must">,
  meetingId: string,
  seat: TeamSeat,
  roster: Roster,
): Promise<string | undefined> {
  return sessionWorkNote(
    sessionWorkSchema.parse(
      await platform.must("session_work", { meetingId }, seat.id),
    ),
    roster,
  );
}
