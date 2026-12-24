import type { FundDb } from "#src/db/types.ts";
import { getBook } from "../book/get-book.ts";
import { addDays } from "../ledger/add-days.ts";
import { averageCostToday } from "../ledger/average-cost.ts";
import { loadPriceSplits } from "../ledger/load-price-splits.ts";
import type { CaseRecord } from "./case-record.ts";
import { expectedReturn, type ExpectedReturn } from "./expected-return.ts";

/** A case version with its expected return, or null when it has no scenarios. */
export type ValuedCaseRecord<T extends CaseRecord = CaseRecord> = T & {
  expectedReturn: ExpectedReturn | null;
};

/** Each case version with its expected return. It reads only the database, so a transaction can call it. */
export async function withExpectedReturns<T extends CaseRecord>(
  db: FundDb,
  records: readonly T[],
  { today }: { today: string },
): Promise<ValuedCaseRecord<T>[]> {
  const symbols = [
    ...new Set(
      records.flatMap(({ symbol, scenarios }) => (scenarios ? [symbol] : [])),
    ),
  ];
  if (symbols.length === 0) {
    return records.map((record) => ({ ...record, expectedReturn: null }));
  }
  const book = await getBook(db, { date: addDays(today, 1), asOf: today });
  const splits = await loadPriceSplits(db, symbols);
  return records.map((record) => ({
    ...record,
    expectedReturn: expectedReturn(record, {
      averageCost: averageCostToday(book, record.symbol),
      splits,
      today,
    }),
  }));
}
