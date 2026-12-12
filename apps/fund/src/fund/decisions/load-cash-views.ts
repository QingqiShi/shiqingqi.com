import { desc } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import type { MarketProvider } from "../market/types.ts";
import { BENCHMARK_SYMBOL } from "../trading-terms.ts";
import { changePct, roundTenth } from "./annualised-return-pct.ts";
import { cashViews, type CashView } from "./decisions-schema.ts";
import { readRecordPrices, type PriceOn } from "./read-record-prices.ts";

/** A cash view as the agents read it; with the benchmark's latest close, also how the S&P 500 moved since. */
export function cashViewRecord(row: CashView, benchmarkNow: PriceOn | null) {
  return {
    id: row.id,
    writtenAt: row.writtenAt.toISOString(),
    writtenBy: row.writtenBy,
    teamSessionId: row.teamSessionId,
    view: row.view,
    checkOn: row.checkOn,
    cashSharePctAtWriting: roundTenth(row.cashShareAtWriting * 100),
    sp500CloseAtWriting: {
      close: row.benchmarkCloseAtWriting,
      date: row.benchmarkCloseDate,
    },
    ...(benchmarkNow === null
      ? {}
      : {
          sp500ReturnSinceWrittenPct: changePct(
            row.benchmarkCloseAtWriting,
            benchmarkNow.close,
          ),
        }),
    outcome:
      row.outcome === null
        ? null
        : {
            result: row.outcome,
            note: row.outcomeNote,
            at: row.outcomeAt?.toISOString() ?? null,
          },
  };
}

/** Every cash view, newest first, with the benchmark's latest close. */
export async function loadCashViews(
  db: FundDb,
  deps: { provider: MarketProvider; now: Date; today: string },
): Promise<{ views: CashView[]; benchmarkNow: PriceOn | null }> {
  const views = await db
    .select()
    .from(cashViews)
    .orderBy(desc(cashViews.writtenAt));
  if (views.length === 0) return { views, benchmarkNow: null };
  const prices = await readRecordPrices(db, {
    symbols: [],
    since: null,
    ...deps,
  });
  return { views, benchmarkNow: prices.latest(BENCHMARK_SYMBOL) };
}
