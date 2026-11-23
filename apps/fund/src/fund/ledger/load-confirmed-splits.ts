import { asc } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { confirmedSplits } from "../fund-schema.ts";
import type { LedgerSplit } from "./replay-ledger.ts";

/** The splits the owner confirmed, oldest first: the only splits the book replays. */
export async function loadConfirmedSplits(db: FundDb): Promise<LedgerSplit[]> {
  return db
    .select({
      symbol: confirmedSplits.symbol,
      date: confirmedSplits.date,
      numerator: confirmedSplits.numerator,
      denominator: confirmedSplits.denominator,
    })
    .from(confirmedSplits)
    .orderBy(asc(confirmedSplits.date), asc(confirmedSplits.symbol));
}
