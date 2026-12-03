import type { TeamSeat } from "./roster.ts";
import { listOf } from "./unheard.ts";

export const FLOOR_LINE = "You have the floor.";
export const MEETING_ENDED = "The meeting has ended.";
export const NO_HANDS = "No hands are raised.";
export const NOT_YOUR_FLOOR =
  "You do not have the floor. Raise your hand, and speak when the portfolio manager calls on you.";
export const NO_MEETING =
  "No meeting is going on. To reach a colleague, send a message.";

/** What a seat gets for a private message during a meeting. */
export const NO_PRIVATE_MESSAGES =
  "A meeting is on: no private messages. To say something, raise your hand, and speak when you have the floor.";
/** What the chair gets for one. */
export const CHAIR_NO_PRIVATE_MESSAGES =
  "A meeting is on: no private messages. Say it to everyone with speak, or end the meeting first.";
export const END_ALONE =
  "end goes alone: say your closing words first, and end the meeting once everyone has heard them.";
export const NOTHING_TO_SAY =
  "There is nothing to say: give a message, or end the meeting with end: true.";

/** `Hands up: <Name>, <Name>`, in the order the hands went up. */
export function handsLine(names: readonly string[]): string {
  return `Hands up: ${names.join(", ")}`;
}

/** What the chair is told when no one has anything more to hear or to do at the meeting. */
export function lullLine(hands: readonly string[]): string {
  return `Everyone has heard what was said. ${hands.length === 0 ? NO_HANDS : handsLine(hands)}`;
}

const are = (names: readonly string[]) => (names.length === 1 ? "is" : "are");

export const CANNOT_BEGIN = "The meeting cannot begin:";

/** Why the chair cannot begin a meeting: colleagues are at work, or it was not shown the reports of `unread` yet. */
export function cannotBegin(
  atWork: readonly string[],
  unread: readonly string[] = [],
): string {
  return [
    CANNOT_BEGIN,
    ...(atWork.length === 0
      ? []
      : [`${listOf(atWork)} ${are(atWork)} at work.`]),
    ...(unread.length === 0
      ? []
      : [`You have not read the report of ${listOf(unread)}.`]),
    "You hear from them at the start of your next turn.",
  ].join(" ");
}

export const CANNOT_END = "The meeting cannot end:";

/** Why the chair cannot end the meeting: colleagues are not done, or it was not told of something. */
export function cannotEnd(
  unfinished: readonly string[],
  untold: boolean,
): string {
  return [
    CANNOT_END,
    ...(unfinished.length === 0
      ? []
      : [
          `${listOf(unfinished)} ${are(unfinished)} still listening or at work.`,
        ]),
    ...(untold ? ["There is something that you have not been told of."] : []),
    "You are told more at the start of your next turn.",
  ].join(" ");
}

/**
 * How a meeting works, for every seat but the chair, before the first
 * speech it hears of each meeting. The owner's wording.
 */
export const MEETING_RULES =
  "This is a meeting with multiple participants: everyone hears what you have to say. Use your judgement to decide when to raise your hand. Private messages are refused during the meeting, and none of your response is automatically sent to anyone.";

/** The chair's turn starts on something else while a colleague has the floor. */
export function notSpokenYet(name: string): string {
  return `${name} has the floor and has not spoken yet.`;
}

/** What the chair is told when the colleague it called on ended its turn and had not spoken. */
export function didNotSpeak(seat: TeamSeat): string {
  return `${seat.name} had the floor and did not speak.`;
}

/** What the chair is told when the colleague it called on is down. */
export function couldNotSpeak(seat: TeamSeat): string {
  return `${seat.name} was given the floor and could not speak.`;
}
