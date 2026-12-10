import type { MessageLogEntry } from "../types.ts";

export type MeetingStateEntry = Pick<
  MessageLogEntry,
  "agent" | "kind" | "toAgents"
>;

/** The part of the meeting state that carries over from one entry to the next. */
export interface MeetingState {
  /** True from the portfolio manager's first `said` entry until the meeting ends. */
  meeting: boolean;
  /** The agents with a hand up, in the order the hands went up. */
  hands: readonly string[];
  /** True when a `meeting_start` entry opened the meeting, so that only a `meeting_end` entry ends it. In message logs from before `meeting_start` existed, the portfolio manager's next `note` entry ends the meeting. */
  opened?: boolean;
  /** How the session stopped, until it is resumed. */
  over?: "closed" | "interrupted";
}

const EMPTY_MEETING_STATE: MeetingState = {
  meeting: false,
  hands: [],
};

/** The entry kinds that reset the meeting state, whatever came before them. */
export const PROCESS_BOUNDARIES = [
  "opened",
  "resumed",
  "interrupted",
  "closed",
];

/** The meeting state after `entry`; `pm` is the portfolio manager's agent id. */
function stepMeetingState(
  meetingState: MeetingState,
  entry: MeetingStateEntry,
  pm: string | undefined,
): MeetingState {
  const without = (agent: string | undefined) =>
    meetingState.hands.filter((id) => id !== agent);
  switch (entry.kind) {
    case "said":
      return {
        ...meetingState,
        meeting: meetingState.meeting || entry.agent === pm,
        hands: without(entry.agent),
      };
    case "meeting_start":
      return entry.agent === pm
        ? { ...EMPTY_MEETING_STATE, meeting: true, opened: true }
        : meetingState;
    case "note":
      return entry.agent === pm && meetingState.opened !== true
        ? EMPTY_MEETING_STATE
        : meetingState;
    case "meeting_end":
      return entry.agent === pm ? EMPTY_MEETING_STATE : meetingState;
    case "hand":
      return meetingState.hands.includes(entry.agent)
        ? meetingState
        : { ...meetingState, hands: [...meetingState.hands, entry.agent] };
    case "hand_down":
      return { ...meetingState, hands: without(entry.agent) };
    case "dismissed":
      return { ...meetingState, hands: without(entry.toAgents[0]) };
    case "opened":
    case "resumed":
      return EMPTY_MEETING_STATE;
    case "interrupted":
    case "closed":
      return { ...EMPTY_MEETING_STATE, over: entry.kind };
    default:
      return meetingState;
  }
}

/** The meeting state after every entry of `entries`, in order. */
export function meetingStateOf(
  entries: readonly MeetingStateEntry[],
  pm: string | undefined,
  from: MeetingState = EMPTY_MEETING_STATE,
): MeetingState {
  return entries.reduce(
    (meetingState, entry) => stepMeetingState(meetingState, entry, pm),
    from,
  );
}
