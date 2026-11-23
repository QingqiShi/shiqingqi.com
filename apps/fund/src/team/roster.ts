import { z } from "zod";
import rosterData from "./roster.json";

export type SeatRole = "pm" | "risk" | "analyst";

/** A seat of the team, as the runner knows it. */
export interface TeamSeat {
  id: string;
  role: SeatRole;
  /** The name the seats see, in the team's working language. */
  name: string;
  /** The name the platform stores and the site shows. */
  displayName: string;
  /** An analyst's brief, as the portfolio manager wrote it; empty for the fixed seats. */
  brief: string;
}

const fixedSchema = z.strictObject({
  id: z.string().regex(/^[a-z][a-z0-9-]*$/),
  role: z.enum(["pm", "risk"]),
  name: z.string().min(1),
  displayName: z.string().min(1),
});

/** The seats every day has, from `roster.json`: the portfolio manager and the risk officer. */
export const FIXED_SEATS: readonly TeamSeat[] = z
  .array(fixedSchema)
  .parse(rosterData)
  .map((seat) => ({ ...seat, brief: "" }));

export function fixedSeat(role: "pm" | "risk"): TeamSeat {
  const seat = FIXED_SEATS.find((candidate) => candidate.role === role);
  if (!seat) throw new Error(`roster.json has no seat with the role ${role}.`);
  return seat;
}

/** `<id>: <Name>`, how a tool description lists a colleague. */
export function colleagueLine(seat: TeamSeat): string {
  return `${seat.id}: ${seat.name}`;
}

/** A seat of the team as the platform gives it back at the open. */
export interface Member {
  id: string;
  role: string;
  name: string;
  brief: string;
}

/** An analyst hired by the portfolio manager, by what the platform gave back. */
export function analystSeat(member: Omit<Member, "role">): TeamSeat {
  return {
    id: member.id,
    role: "analyst",
    name: member.name,
    displayName: member.name,
    brief: member.brief,
  };
}

/**
 * The team of a run, which every part of the runner reads live: the fixed
 * seats, and the analysts the platform holds, which the open loads and a
 * hire or a dismissal changes during the day. A seat that was let go is no
 * longer on the team, but its name is still known, because the record and
 * a turn that was already running still name it.
 */
export class Roster {
  readonly #known = new Map<string, TeamSeat>();
  readonly #gone = new Set<string>();
  /** Analysts sent with the open: a made-up past's own team, never a hire. */
  readonly #seeded: readonly TeamSeat[];

  constructor({ seeded = [] }: { seeded?: readonly TeamSeat[] } = {}) {
    this.#seeded = seeded;
    for (const seat of FIXED_SEATS) this.#known.set(seat.id, seat);
  }

  /** The seats on the team now: the fixed seats, then the analysts in the order they joined. */
  get seats(): readonly TeamSeat[] {
    return [...this.#known.values()].filter((seat) => !this.#gone.has(seat.id));
  }

  /** True when the seat is on the team now. */
  has(id: string): boolean {
    return this.#known.has(id) && !this.#gone.has(id);
  }

  /** True when the seat was let go. */
  gone(id: string): boolean {
    return this.#gone.has(id);
  }

  /** Any seat the run knows, on the team or let go. */
  find(id: string): TeamSeat | undefined {
    return this.#known.get(id);
  }

  readonly nameOf = (id: string): string => this.#known.get(id)?.name ?? id;

  chair(): TeamSeat {
    return fixedSeat("pm");
  }

  risk(): TeamSeat {
    return fixedSeat("risk");
  }

  /** What `open_meeting` gets: the fixed seats with the names the site shows, and the seeded analysts. */
  forOpen(): { id: string; role: string; name: string; brief?: string }[] {
    return [...FIXED_SEATS, ...this.#seeded].map((seat) => ({
      id: seat.id,
      role: seat.role,
      name: seat.displayName,
      ...(seat.role === "analyst" ? { brief: seat.brief } : {}),
    }));
  }

  /** At the open: the team the platform holds, and the names of the analysts who were let go. */
  load(
    team: readonly Member[],
    former: readonly { id: string; name: string }[],
  ): void {
    for (const seat of [...this.#known.values()]) {
      if (seat.role === "analyst") this.#known.delete(seat.id);
    }
    this.#gone.clear();
    for (const member of team) {
      if (member.role === "analyst") this.join(analystSeat(member));
    }
    for (const { id, name } of former) {
      this.#known.set(id, analystSeat({ id, name, brief: "" }));
      this.#gone.add(id);
    }
  }

  join(seat: TeamSeat): void {
    this.#known.set(seat.id, seat);
    this.#gone.delete(seat.id);
  }

  leave(id: string): void {
    if (this.#known.has(id)) this.#gone.add(id);
  }
}
