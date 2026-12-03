import type { DownSeats } from "./down-seats.ts";
import { atWork } from "./new-turn.ts";
import type { Roster } from "./roster.ts";
import type { Turn } from "./types.ts";
import type { RecordLine } from "./unheard.ts";

/** What `AtWork` reads of the team. */
interface AtWorkHost {
  roster: Roster;
  current: (seatId: string) => Turn | undefined;
  down: DownSeats;
  /** What is queued for the record and not on it yet. */
  queued: () => Iterable<Pick<RecordLine, "seat" | "kind" | "toSeats">>;
  /** True when something that starts a turn of work waits for the seat. */
  wantsWork: (seatId: string) => boolean;
}

/**
 * Who is at work: a seat, from the instant something that starts a turn of
 * work is queued to it or waits for it, until what it wrote at the end of
 * that turn is on the record. A seat that is down is not, unless the chair
 * has sent it a message since.
 */
export class AtWork {
  readonly #host: AtWorkHost;

  constructor(host: AtWorkHost) {
    this.#host = host;
  }

  /** The chair's colleagues who are at work. */
  colleagues(): string[] {
    const chair = this.#host.roster.chair().id;
    return this.#host.roster.seats
      .map((seat) => seat.id)
      .filter((id) => id !== chair && this.#isAtWork(id));
  }

  #isAtWork(seatId: string): boolean {
    const { roster, current, down, queued, wantsWork } = this.#host;
    const turn = current(seatId);
    if (atWork(turn)) return true;
    const sent = [...queued()].some(
      ({ seat, kind, toSeats }) =>
        kind === "message" &&
        toSeats.includes(seatId) &&
        (!down.has(seatId) || seat === roster.chair().id),
    );
    if (sent) return true;
    // The turn that a message of the chair started uses up that call.
    const called =
      turn === undefined || turn.closed ? down.called(seatId) : undefined;
    return called ?? wantsWork(seatId);
  }
}
