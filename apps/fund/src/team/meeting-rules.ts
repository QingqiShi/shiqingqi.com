import type { TeamAgent } from "./roster.ts";
import { listOf } from "./undelivered.ts";

export const CALLED_ON_LINE = "The portfolio manager has called on you.";
export const MEETING_ENDED = "The meeting has ended.";
export const NO_HANDS = "No hands are raised.";
export const NOT_CALLED_ON =
  "You can speak only in a turn that tells you the portfolio manager has called on you, and only once. Raise your hand, and speak when the portfolio manager calls on you.";
export const NO_MEETING =
  "No meeting is going on. To reach a colleague, send a private message.";

/** What an agent other than the PM gets for a private message during a meeting. */
export const NO_PRIVATE_MESSAGES =
  "A meeting is on: no private messages. To say something, raise your hand, and speak when the portfolio manager calls on you.";
/** What the PM gets for one. */
export const PM_NO_PRIVATE_MESSAGES =
  "A meeting is on: no private messages. Say it to everyone with speak, or end the meeting first.";
export const END_ALONE =
  "end must be the only field in the call. Say your closing words first, and end the meeting once everyone has heard them.";
export const NOTHING_TO_SAY =
  "There is nothing to say: give a message, or end the meeting with end: true.";

/** `Hands up: <Name>, <Name>`, in the order the hands went up. */
export function handsLine(names: readonly string[]): string {
  return `Hands up: ${names.join(", ")}`;
}

/** What the PM is told when no one has anything more to hear or to do at the meeting. */
export function everyoneHeardLine(hands: readonly string[]): string {
  return `Everyone has heard what was said. ${hands.length === 0 ? NO_HANDS : handsLine(hands)}`;
}

const are = (names: readonly string[]) => (names.length === 1 ? "is" : "are");

export const CANNOT_BEGIN = "The meeting cannot begin:";

/** Why the PM cannot begin a meeting: colleagues are busy, or the reports of `unread` were not delivered to it yet. */
export function cannotBegin(
  busy: readonly string[],
  unread: readonly string[] = [],
): string {
  return [
    CANNOT_BEGIN,
    ...(busy.length === 0 ? [] : [`${listOf(busy)} ${are(busy)} busy.`]),
    ...(unread.length === 0
      ? []
      : [`You have not read the report of ${listOf(unread)}.`]),
    "You hear from them at the start of your next turn.",
  ].join(" ");
}

export const CANNOT_END = "The meeting cannot end:";

/** Why the PM cannot end the meeting: colleagues are not done, or it was not told of something. */
export function cannotEnd(
  unfinished: readonly string[],
  untold: boolean,
): string {
  return [
    CANNOT_END,
    ...(unfinished.length === 0
      ? []
      : [`${listOf(unfinished)} ${are(unfinished)} still listening or busy.`]),
    ...(untold ? ["There is something that you have not been told of."] : []),
    "You are told more at the start of your next turn.",
  ].join(" ");
}

/**
 * How a meeting works, told to every agent except the PM before the first
 * speech it hears in each meeting.
 */
export const MEETING_RULES =
  "This is a meeting with several participants, and everyone at it hears what you say. Decide for yourself when to raise your hand. Private messages are denied while the meeting is on. Nothing in your response is sent to anyone automatically.";

/** What the PM is told when its turn starts for another reason while the colleague it called on has not spoken. */
export function notSpokenYet(name: string): string {
  return `You called on ${name}, who has not spoken yet.`;
}

/** What the PM is told when the colleague it called on ended its turn and had not spoken. */
export function didNotSpeak(agent: TeamAgent): string {
  return `You called on ${agent.name}, who did not speak.`;
}

/** What the PM is told when the colleague it called on is unavailable. */
export function couldNotSpeak(agent: TeamAgent): string {
  return `You called on ${agent.name}, who could not speak.`;
}
