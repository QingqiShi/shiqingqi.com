import "server-only";
import type { FundDb } from "#src/db/types.ts";
import { seats } from "../fund-schema.ts";

/** The name of each seat of the roster, by seat id. */
export type SeatNames = Record<string, string>;

export async function loadSeatNames(db: FundDb): Promise<SeatNames> {
  const rows = await db.select({ id: seats.id, name: seats.name }).from(seats);
  return Object.fromEntries(rows.map((row) => [row.id, row.name]));
}
