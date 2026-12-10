import { emptyDelivered } from "./delivery-file.ts";
import type { TeamAgent } from "./roster.ts";
import type { Turn } from "./types.ts";

/** The tools that only show that an agent wants to speak. An agent that calls only these is still listening. */
const HAND_TOOLS = new Set(["raise_hand", "lower_hand"]);

/** The meeting tools. An agent that calls only these has done no work of its own. */
const MEETING_TOOLS = new Set(["speak", ...HAND_TOOLS]);

/** Records that the turn called `tool`. */
export function called(turn: Turn, tool: string): void {
  if (!HAND_TOOLS.has(tool)) turn.calledWork = true;
  if (!MEETING_TOOLS.has(tool)) turn.worked = true;
}

/**
 * True when the turn only heard speech and called no tool but the hand
 * tools. Such a turn writes nothing at its end.
 */
export function hearing(turn: Turn): boolean {
  return turn.speechOnly && !turn.calledWork;
}

/** True when the turn has so far done only meeting things: it heard speech, raised a hand or spoke. */
function atMeetingOnly(turn: Turn): boolean {
  return turn.byMeeting && !turn.worked;
}

/** True while the turn is a turn of work, until what it wrote at its end is in the message log. */
export function busy(turn: Turn | undefined): boolean {
  return (
    turn !== undefined && turn.collected && !turn.closed && !atMeetingOnly(turn)
  );
}

/**
 * True when what the turn writes at its end is a report to the PM. That is
 * the case for a turn of work by an analyst or the risk officer, unless a
 * meeting is on (`meetingOn`).
 */
export function reports(turn: Turn, meetingOn: boolean): boolean {
  return turn.agent.role !== "pm" && !atMeetingOnly(turn) && !meetingOn;
}

/** A new turn of `agent`, which the runner has just decided to start. */
export function newTurn(id: number, agent: TeamAgent): Turn {
  return {
    id,
    agent,
    started: Date.now(),
    delivered: emptyDelivered(),
    taken: { pendingNotices: [], lines: [], news: [] },
    collected: false,
    note: undefined,
    start: false,
    speechOnly: false,
    byMeeting: false,
    everyoneHeard: false,
    spoke: false,
    calledWork: false,
    worked: false,
    closed: false,
  };
}
