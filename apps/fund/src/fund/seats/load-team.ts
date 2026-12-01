import { asc } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { seats } from "../fund-schema.ts";
import type { Seat } from "../types.ts";

export type TeamMember = Pick<Seat, "id" | "role" | "name" | "brief">;

/**
 * The team now: every seat that is not dismissed, oldest first; and the
 * analysts who were let go, whose names the record still needs.
 */
export async function loadTeam(db: FundDb): Promise<{
  team: TeamMember[];
  formerAnalysts: Pick<Seat, "id" | "name">[];
}> {
  const rows = await db
    .select()
    .from(seats)
    .orderBy(asc(seats.createdAt), asc(seats.id));
  return {
    team: rows
      .filter((seat) => seat.dismissedAt === null)
      .map(({ id, role, name, brief }) => ({ id, role, name, brief })),
    formerAnalysts: rows
      .filter((seat) => seat.dismissedAt !== null)
      .map(({ id, name }) => ({ id, name })),
  };
}

/** What a seat is told of a colleague who was let go, when it addresses them. */
export function noLongerWithFund(name: string): string {
  return `The ${name} is no longer with the fund.`;
}
