import { eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { cashEntries, fills } from "../fund-schema.ts";
import { getDividends } from "../market/get-dividends.ts";
import { getSplits } from "../market/get-splits.ts";
import type { Dividend } from "../types.ts";
import { addDays } from "./add-days.ts";
import { loadConfirmedSplits } from "./load-confirmed-splits.ts";
import { loadSpinOffs } from "./load-spin-offs.ts";
import {
  dividendKey,
  waitingDividends,
  type HoldingsInput,
  type WaitingDividend,
} from "./waiting-dividends.ts";

/** What the shares behind a dividend are counted from, and the dividends of the data. */
export interface DividendBasis {
  holdings: HoldingsInput;
  /** Amounts as paid per share on the ex-date, with corrections applied. */
  dividends: Dividend[];
  /** The `dedupeKey`s of the dividends the owner has recorded. */
  recordedKeys: Set<string>;
}

/** The sources from which the dividends with an ex-date up to `asOf` and their shares are counted. */
export async function loadDividendBasis(
  db: FundDb,
  { asOf }: { asOf: string },
): Promise<DividendBasis> {
  const fillRows = await db.select().from(fills);
  const spinOffs = await loadSpinOffs(db);
  const symbols = [
    ...new Set([
      ...fillRows.map((fill) => fill.symbol),
      ...spinOffs.map((spinOff) => spinOff.newSymbol),
    ]),
  ];
  const recorded = await db
    .select({ symbol: cashEntries.symbol, exDate: cashEntries.exDate })
    .from(cashEntries)
    .where(eq(cashEntries.kind, "dividend"));
  const recordedKeys = new Set(
    recorded.flatMap(({ symbol, exDate }) =>
      symbol === null || exDate === null ? [] : [dividendKey(symbol, exDate)],
    ),
  );
  if (symbols.length === 0) {
    return {
      holdings: { fills: [], splits: [], spinOffs: [] },
      dividends: [],
      recordedKeys,
    };
  }
  // The owner's answer about a split wins over the data's ratio, also the
  // answer "no split", which is stored as 1 for 1.
  const confirmed = new Map(
    (await loadConfirmedSplits(db)).map((split) => [
      `${split.symbol}:${split.date}`,
      split,
    ]),
  );
  const dataSplits = await getSplits(db, symbols, {
    before: addDays(asOf, 1),
  });
  const inData = new Set(
    dataSplits.map((split) => `${split.symbol}:${split.date}`),
  );
  return {
    holdings: {
      fills: fillRows,
      spinOffs,
      splits: [
        ...dataSplits.map(
          (split) => confirmed.get(`${split.symbol}:${split.date}`) ?? split,
        ),
        ...[...confirmed.entries()].flatMap(([key, split]) =>
          inData.has(key) ? [] : [split],
        ),
      ],
    },
    dividends: await getDividends(db, symbols, { before: addDays(asOf, 1) }),
    recordedKeys,
  };
}

/**
 * The dividends with an ex-date up to `asOf` that the fund is owed by the
 * data and the owner has not recorded. A key in `leaveOut` counts as not
 * recorded, so that an edit can check its own dividend as the record did.
 */
export async function loadWaitingDividends(
  db: FundDb,
  { asOf, leaveOut }: { asOf: string; leaveOut?: string },
): Promise<WaitingDividend[]> {
  const { holdings, dividends, recordedKeys } = await loadDividendBasis(db, {
    asOf,
  });
  if (leaveOut !== undefined) recordedKeys.delete(leaveOut);
  return waitingDividends({ ...holdings, dividends, recordedKeys, asOf });
}
