import { desc } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { universeUpdates } from "../fund-schema.ts";
import { universeAsOf } from "./accept-universe.ts";

/** The newest attempt to update the universe, when it was refused or failed. */
export interface UniverseProblem {
  outcome: "rejected" | "failed";
  /** An ISO instant. */
  attemptedAt: string;
  /** The holdings date of the file it refused; null when there was no file. */
  asOf: string | null;
  reason: string;
  /** The holdings date of the list still in force; null while the fund still uses its starting list. */
  asOfInForce: string | null;
}

/** The newest attempt to update the universe, when it was refused or failed; else null. */
export async function loadUniverseProblem(
  db: FundDb,
): Promise<UniverseProblem | null> {
  const newest = (
    await db
      .select()
      .from(universeUpdates)
      .orderBy(desc(universeUpdates.attemptedAt))
      .limit(1)
  ).at(0);
  if (
    newest === undefined ||
    (newest.outcome !== "rejected" && newest.outcome !== "failed")
  ) {
    return null;
  }
  return {
    outcome: newest.outcome,
    attemptedAt: newest.attemptedAt.toISOString(),
    asOf: newest.asOf,
    reason: newest.reason ?? "",
    asOfInForce: await universeAsOf(db),
  };
}
