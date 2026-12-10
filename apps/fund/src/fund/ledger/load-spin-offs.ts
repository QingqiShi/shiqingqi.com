import { asc } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { fills, spinOffs } from "../fund-schema.ts";
import { getCloses } from "../market/get-closes.ts";
import type { SpinOff } from "../types.ts";
import { loadConfirmedSplits } from "./load-confirmed-splits.ts";
import { sharesHeldAtOpen } from "./waiting-dividends.ts";

const AFTER_EVERY_CLOSE = "9999-12-31";

/** The first close on or after `date`, as traded then; null when none is stored. */
async function firstCloseFrom(
  db: FundDb,
  symbol: string,
  date: string,
): Promise<number | null> {
  const bar = (
    await getCloses(db, [symbol], { from: date, before: AFTER_EVERY_CLOSE })
  )
    .get(symbol)
    ?.at(0);
  return bar && bar.close > 0 ? bar.close : null;
}

/**
 * The spin-offs that the user recorded, oldest first. The book replays
 * each one. The user can record a spin-off before the first closes on or
 * after its date are stored. Once those closes are stored, the spin-off
 * moves its part of the parent's cost. This function works that part out on
 * each read, from those closes and the parent's shares at the open of the
 * date, as the record would have.
 */
export async function loadSpinOffs(db: FundDb): Promise<SpinOff[]> {
  const rows = await db
    .select()
    .from(spinOffs)
    .orderBy(
      asc(spinOffs.date),
      asc(spinOffs.parentSymbol),
      asc(spinOffs.newSymbol),
    );
  const unpriced = (row: SpinOff) =>
    row.parentClose === null || (row.shares > 0 && row.newClose === null);
  if (!rows.some(unpriced)) return rows;
  const holdings = {
    fills: await db.select().from(fills),
    splits: await loadConfirmedSplits(db),
    spinOffs: rows,
  };
  const loaded: SpinOff[] = [];
  for (const row of rows) {
    if (!unpriced(row)) {
      loaded.push(row);
      continue;
    }
    const parentClose =
      row.parentClose ?? (await firstCloseFrom(db, row.parentSymbol, row.date));
    const newClose =
      row.shares === 0
        ? row.newClose
        : (row.newClose ?? (await firstCloseFrom(db, row.newSymbol, row.date)));
    if (parentClose === null || (row.shares > 0 && newClose === null)) {
      loaded.push(row);
      continue;
    }
    const parentValue =
      sharesHeldAtOpen(holdings, row.parentSymbol, row.date) * parentClose;
    const received = row.shares * (newClose ?? 0) + row.cashUsd;
    loaded.push({
      ...row,
      parentClose,
      newClose,
      costShare: received / (received + parentValue),
      cashCostShare: received > 0 ? row.cashUsd / received : 0,
    });
  }
  return loaded;
}
