import { emptyDelivered } from "./delivery-file.ts";
import type { TeamAgent } from "./roster.ts";
import type { Turn } from "./types.ts";

/** The tools that only show that an agent wants to speak: calling them is still listening. */
const HAND_TOOLS = new Set(["raise_hand", "lower_hand"]);

/** The tools of the meeting: calling only these is no work of the agent's own. */
const MEETING_TOOLS = new Set(["speak", ...HAND_TOOLS]);

/** The turn called a tool. */
export function called(turn: Turn, tool: string): void {
  if (!HAND_TOOLS.has(tool)) turn.calledWork = true;
  if (!MEETING_TOOLS.has(tool)) turn.worked = true;
}

/**
 * The turn only heard speech and called nothing but the hand tools: it
 * writes nothing at its end.
 */
export function hearing(turn: Turn): boolean {
  return turn.speechOnly && !turn.calledWork;
}

/** The turn's only doing so far was at the meeting: it heard, raised a hand or spoke. */
function atMeetingOnly(turn: Turn): boolean {
  return turn.byMeeting && !turn.worked;
}

/** The turn is a turn of work, until what it wrote at its end is in the message log. */
export function busy(turn: Turn | undefined): boolean {
  return (
    turn !== undefined && turn.collected && !turn.closed && !atMeetingOnly(turn)
  );
}

/**
 * What the turn wrote at its end is a report to the PM: a turn of work of
 * an analyst or the risk officer gives one, unless a meeting is on
 * (`meetingOn`).
 */
export function reports(turn: Turn, meetingOn: boolean): boolean {
  return turn.agent.role !== "pm" && !atMeetingOnly(turn) && !meetingOn;
}

/** A turn of `agent` that the program has just decided on. */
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
