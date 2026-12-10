import type { FundDb } from "#src/db/types.ts";
import { fills } from "../fund-schema.ts";
import { getCloses } from "../market/get-closes.ts";
import { getSplits } from "../market/get-splits.ts";
import { addDays } from "./add-days.ts";
import { loadConfirmedSplits } from "./load-confirmed-splits.ts";
import { loadSpinOffs } from "./load-spin-offs.ts";
import { roundCents } from "./round-cents.ts";
import {
  unconfirmedSplits,
  type UnconfirmedSplit,
} from "./unconfirmed-splits.ts";

/** The splits with a date up to `asOf` on shares the fund held, that the user has not confirmed yet. */
export async function loadUnconfirmedSplits(
  db: FundDb,
  { asOf }: { asOf: string },
): Promise<UnconfirmedSplit[]> {
  const fillRows = await db.select().from(fills);
  const spinOffs = await loadSpinOffs(db);
  const symbols = [
    ...new Set([
      ...fillRows.map((fill) => fill.symbol),
      ...spinOffs.map((spinOff) => spinOff.newSymbol),
    ]),
  ];
  if (symbols.length === 0) return [];
  const unconfirmed = unconfirmedSplits({
    fills: fillRows,
    confirmedSplits: await loadConfirmedSplits(db),
    spinOffs,
    dataSplits: await getSplits(db, symbols, { before: addDays(asOf, 1) }),
    closeOn: () => undefined,
    asOf,
  });
  const priced: UnconfirmedSplit[] = [];
  for (const split of unconfirmed) {
    const bar =
      split.cashUsd === null
        ? (
            await getCloses(db, [split.symbol], {
              from: split.date,
              before: addDays(split.date, 1),
            })
          )
            .get(split.symbol)
            ?.at(0)
        : undefined;
    priced.push(
      bar?.date === split.date
        ? { ...split, cashUsd: roundCents(split.fractionalShares * bar.close) }
        : split,
    );
  }
  return priced;
}
