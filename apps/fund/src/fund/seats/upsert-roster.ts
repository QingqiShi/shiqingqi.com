import { inArray, sql } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { seats } from "../fund-schema.ts";
import { PlatformError } from "../platform-error.ts";
import type { Seat } from "../types.ts";

export type RosterSeat = Pick<Seat, "id" | "role" | "name"> & {
  brief?: string;
};

/** Names the platform writes as a speaker or an author, so no seat may take them. */
const RESERVED_IDS = new Set(["platform", "owner"]);

/**
 * Writes the seats the runner sends at the open: the fixed seats, whose
 * role and name it updates, and the analysts of a made-up team, which it
 * only adds, so that it never changes an analyst's name or brief, and never
 * brings back one who was let go. A seat that is not in the roster stays,
 * because the record, files and orders still name it.
 */
export async function upsertRoster(
  db: FundDb,
  roster: readonly RosterSeat[],
  now = new Date(),
): Promise<void> {
  if (roster.length === 0) {
    throw new PlatformError(400, "empty_roster", "The roster has no seats.");
  }
  const cleaned = roster.map((seat) => ({
    id: seat.id.trim(),
    role: seat.role.trim(),
    name: seat.name.trim(),
    brief: seat.brief?.trim() ?? "",
  }));
  const ids = new Set<string>();
  for (const seat of cleaned) {
    if (seat.id === "" || seat.role === "") {
      throw new PlatformError(
        400,
        "invalid_roster",
        "Each seat of the roster needs an id and a role.",
      );
    }
    if (RESERVED_IDS.has(seat.id)) {
      throw new PlatformError(
        400,
        "invalid_roster",
        `The seat id ${seat.id} is reserved for the platform. Give the seat another id.`,
      );
    }
    if (ids.has(seat.id)) {
      throw new PlatformError(
        400,
        "invalid_roster",
        `The roster has the seat id ${seat.id} twice. Each seat needs its own id.`,
      );
    }
    ids.add(seat.id);
  }
  const stored = await db
    .select({ id: seats.id, role: seats.role })
    .from(seats)
    .where(inArray(seats.id, [...ids]));
  for (const { id, role } of stored) {
    if (cleaned.find((seat) => seat.id === id)?.role !== role) {
      throw new PlatformError(
        400,
        "invalid_roster",
        `The seat id ${id} belongs to a seat with the role ${role}. Give the seat another id.`,
      );
    }
  }
  const values = (role: "analyst" | "fixed") =>
    cleaned
      .filter((seat) => (seat.role === "analyst") === (role === "analyst"))
      .map((seat) => ({ ...seat, createdAt: now, updatedAt: now }));
  const fixed = values("fixed");
  if (fixed.length > 0) {
    await db
      .insert(seats)
      .values(fixed)
      .onConflictDoUpdate({
        target: seats.id,
        set: {
          name: sql`excluded.name`,
          updatedAt: sql`excluded.updated_at`,
        },
      });
  }
  const analysts = values("analyst");
  if (analysts.length > 0) {
    await db.insert(seats).values(analysts).onConflictDoNothing();
  }
}
