import { eq, min } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { teamSessions } from "../fund-schema.ts";
import { getCloses } from "../market/get-closes.ts";
import { BENCHMARK_SYMBOL } from "../trading-terms.ts";
import { addDays } from "./add-days.ts";
import {
  fundRecord,
  fundStartOn,
  type FundRecord,
  type FundStart,
} from "./fund-record.ts";
import type { StoredLedger } from "./load-ledger.ts";
import type { ValuationSplits } from "./value-at-prices.ts";
import { valuedSymbols } from "./valued-symbols.ts";

/** The fund's start: the date of the first team session that is not the former team's. Null before it. */
export async function loadFundStart(db: FundDb): Promise<FundStart | null> {
  const [row] = await db
    .select({ date: min(teamSessions.date) })
    .from(teamSessions)
    .where(eq(teamSessions.archived, false));
  return row.date === null ? null : fundStartOn(row.date);
}

/** The fund's record (`fundRecord`) from the closes on or before its base date; null before the fund's start. */
export async function loadFundRecord(
  db: FundDb,
  ledger: StoredLedger,
  splits: ValuationSplits,
): Promise<FundRecord | null> {
  const start = await loadFundStart(db);
  if (start === null) return null;
  const closes = await getCloses(db, valuedSymbols(ledger), {
    before: addDays(start.baseDate, 1),
    tradingDays: 1,
  });
  return fundRecord(ledger, start, {
    priceOf: (symbol) => {
      const last = closes.get(symbol)?.at(-1);
      return last && { price: last.close, date: last.date };
    },
    splits,
    benchmarkClose: closes.get(BENCHMARK_SYMBOL)?.at(-1)?.close,
  });
}
