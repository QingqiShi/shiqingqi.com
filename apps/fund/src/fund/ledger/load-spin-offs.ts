import { asc } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { spinOffs } from "../fund-schema.ts";
import type { SpinOff } from "../types.ts";

/** The spin-offs the owner recorded, oldest first: the book replays each one. */
export async function loadSpinOffs(db: FundDb): Promise<SpinOff[]> {
  return db
    .select()
    .from(spinOffs)
    .orderBy(
      asc(spinOffs.date),
      asc(spinOffs.parentSymbol),
      asc(spinOffs.newSymbol),
    );
}
