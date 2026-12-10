import { asc } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { cashEntries, fills } from "../fund-schema.ts";
import type { CashEntry, Fill, SpinOff } from "../types.ts";
import { loadConfirmedSplits } from "./load-confirmed-splits.ts";
import { loadSpinOffs } from "./load-spin-offs.ts";
import type { LedgerSplit } from "./replay-ledger.ts";

export interface StoredLedger {
  /** Oldest first. */
  fills: Fill[];
  /** The splits the user confirmed. */
  splits: LedgerSplit[];
  /** The spin-offs the user recorded. */
  spinOffs: SpinOff[];
  cashEntries: CashEntry[];
  /** Every stock the book has held: the symbols of the fills and of the spin-offs' new shares. */
  heldSymbols: string[];
}

/** Everything that the book is replayed from, as stored. */
export async function loadLedger(db: FundDb): Promise<StoredLedger> {
  const fillRows = await db
    .select()
    .from(fills)
    .orderBy(asc(fills.filledOn), asc(fills.createdAt));
  const cashRows = await db
    .select()
    .from(cashEntries)
    .orderBy(asc(cashEntries.date));
  const splits = await loadConfirmedSplits(db);
  const spinOffs = await loadSpinOffs(db);
  return {
    fills: fillRows,
    splits,
    spinOffs,
    cashEntries: cashRows,
    heldSymbols: [
      ...new Set([
        ...fillRows.map((fill) => fill.symbol),
        ...spinOffs.map((spinOff) => spinOff.newSymbol),
      ]),
    ],
  };
}
