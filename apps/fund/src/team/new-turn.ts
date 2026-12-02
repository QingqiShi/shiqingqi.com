import type { TeamSeat } from "./roster.ts";
import { emptySeen } from "./seat-marks.ts";
import type { Turn } from "./types.ts";

/**
 * The turn only heard speech, was shown no message or report, and called
 * nothing but the hand tools: it writes nothing at its end.
 */
export function hearing(turn: Turn): boolean {
  return turn.speechOnly && !turn.calledWork && !turn.addressed;
}

/**
 * The turn is at its seat's own work now. Once its session has ended it is
 * not, also while the program still records its report and syncs its
 * files: the chair is never told that an analyst finished and is at work.
 */
export function atWork(turn: Turn | undefined): boolean {
  return (
    turn !== undefined && turn.collected && !turn.sessionDone && !hearing(turn)
  );
}

/**
 * What the turn wrote at its end (`wrote`) is a report to the chair: an
 * analyst's turn of work, one that did more than the meeting or was shown
 * a message, that wrote something. A turn whose only doing was at the
 * meeting gives none, because the chair heard what was said there, and a
 * blank text would cost the chair a turn that holds nothing.
 */
export function reports(turn: Turn, wrote: string): boolean {
  return (
    turn.seat.role === "analyst" &&
    !hearing(turn) &&
    (!turn.byMeeting || turn.worked || turn.addressed) &&
    wrote.trim() !== ""
  );
}

/** A turn of `seat` that the program has just decided on. */
export function newTurn(id: number, seat: TeamSeat): Turn {
  return {
    id,
    seat,
    started: Date.now(),
    seen: emptySeen(),
    taken: { dues: [], lines: [], news: [] },
    collected: false,
    note: undefined,
    start: false,
    speechOnly: false,
    byMeeting: false,
    addressed: false,
    calledWork: false,
    worked: false,
    sessionDone: false,
    blockedMs: 0,
    failedAttempts: 0,
  };
}
