import type { cutOffMeeting } from "./cut-off-meeting.ts";
import type { Roster, TeamSeat } from "./roster.ts";
import { isSpeech, listOf, type RecordLine } from "./unheard.ts";

/** On the portfolio manager's first turn of a resumed run, unless that turn starts the day. */
export const RESUME_LINE =
  "Today's work was interrupted earlier and is now resuming. Today's orders and the files show how far it got.";

/** On the first turn of a resumed run of a seat other than the portfolio manager that had started its day. */
export function seatResumeLine(
  cutOff: ReturnType<typeof cutOffMeeting>,
): string {
  return cutOff === undefined
    ? RESUME_LINE
    : `${RESUME_LINE} The interruption cut a meeting short.`;
}

export const EARLIER_HEADING =
  "You do not remember the part of today before the interruption. What you wrote in it, in order:";

/**
 * What a seat wrote before the interruption: its messages, what it said at
 * a meeting, the text at the end of each of its turns, and for the
 * portfolio manager who it hired and let go. The seat's new session has
 * none of it, and no file that the seat can read holds its messages and
 * those texts. Undefined when it wrote nothing.
 */
export function earlierToday(
  lines: readonly RecordLine[],
  seat: TeamSeat,
  roster: Roster,
): string | undefined {
  const nameOf = (id: string) => `the ${roster.nameOf(id)}`;
  const own = lines.flatMap((line) => {
    if (line.seat !== seat.id) return [];
    if (line.kind === "message") {
      return [`To ${listOf(line.toSeats.map(nameOf))}: ${line.body}`];
    }
    if (line.kind === "hired") {
      return line.toSeats.map((id) => `You hired ${nameOf(id)} (${id}).`);
    }
    if (line.kind === "dismissed") {
      return line.toSeats.map((id) => `You let ${nameOf(id)} go: ${line.body}`);
    }
    if (isSpeech(line)) return [`At a meeting: ${line.body}`];
    return line.kind === "note" ? [`At the end of a turn: ${line.body}`] : [];
  });
  return own.length === 0 ? undefined : [EARLIER_HEADING, ...own].join("\n\n");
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
