import type { TeamSeat } from "./roster.ts";
import { emptySeen } from "./seat-marks.ts";
import type { Turn } from "./types.ts";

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
    calledWork: false,
    sessionDone: false,
    blockedMs: 0,
    failedAttempts: 0,
  };
}
