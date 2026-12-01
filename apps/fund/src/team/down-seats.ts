import type { TeamSeat } from "./roster.ts";
import type { RecordLine } from "./unheard.ts";

/** What the portfolio manager is told when a colleague's turn failed in every attempt. */
export function seatDownLine(
  seat: TeamSeat,
  reason: string,
  attempts: number,
): string {
  return `The ${seat.name} is unavailable: a technical problem stopped their work ${String(attempts)} times in a row (${reason}). They stay out until you message them again, which is their next try.`;
}

/**
 * The seats whose turn failed in every attempt. Only a message of the
 * chair that arrives after a seat went down starts that seat's next turn.
 */
export class DownSeats {
  readonly #down = new Map<string, { reason: string; called: boolean }>();

  has(seatId: string): boolean {
    return this.#down.has(seatId);
  }

  /** Undefined when the seat is not down; else true when the chair has sent it a message since. */
  called(seatId: string): boolean | undefined {
    return this.#down.get(seatId)?.called;
  }

  went(seatId: string, reason: string): void {
    this.#down.set(seatId, { reason, called: false });
  }

  /** A turn of the seat worked. */
  back(seatId: string): void {
    this.#down.delete(seatId);
  }

  /** An entry was delivered: a message of the chair calls the seats it is for. */
  delivered(line: RecordLine, chairId: string): void {
    if (line.kind !== "message" || line.seat !== chairId) return;
    for (const seatId of line.toSeats) {
      const down = this.#down.get(seatId);
      if (down !== undefined) down.called = true;
    }
  }

  /** A turn of the seat starts: the message that called it is used. */
  starting(seatId: string): void {
    const down = this.#down.get(seatId);
    if (down !== undefined) down.called = false;
  }

  unsolved(): { seatId: string; reason: string }[] {
    return [...this.#down].map(([seatId, { reason }]) => ({ seatId, reason }));
  }
}
