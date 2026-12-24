import { count, desc, eq } from "drizzle-orm";
import "server-only";
import type { FundDb } from "#src/db/types.ts";
import {
  caseRecord,
  trackedRecord,
  type CaseRecord,
  type ScenariosRecord,
  type TrackedCaseRecord,
} from "../decisions/case-record.ts";
import { investmentCases } from "../decisions/decisions-schema.ts";
import { trackCases } from "../decisions/load-current-cases.ts";
import { loadViewTitles } from "../decisions/load-current-views.ts";
import {
  scenariosNow,
  type WrittenScenarios,
} from "../decisions/scenarios-now.ts";
import {
  withExpectedReturns,
  type ValuedCaseRecord,
} from "../decisions/with-expected-returns.ts";
import { orderNotes, orders, tradeLogEntries } from "../fund-schema.ts";
import { loadPriceSplits } from "../ledger/load-price-splits.ts";
import type { LedgerSplit } from "../ledger/replay-ledger.ts";
import { getInstruments } from "../market/get-instruments.ts";
import type { MarketProvider } from "../market/types.ts";
import { marketToday } from "./market-today.ts";

/** The symbol of a stock's address, as the records write it. */
export function stockSymbol(raw: string): string {
  return raw.trim().toUpperCase();
}

export async function loadStockName(
  db: FundDb,
  symbol: string,
): Promise<string | null> {
  return (await getInstruments(db, { symbols: [symbol] })).at(0)?.name ?? null;
}

/** The rows of a stock's case, the newest version first. */
function versionsOf(db: FundDb, symbol: string) {
  return db
    .select()
    .from(investmentCases)
    .where(eq(investmentCases.symbol, symbol))
    .orderBy(desc(investmentCases.version));
}

/** How a stock that the fund passed on has moved since, and the index over the same time, in percent. */
export interface SincePass {
  /** The day of the price that the fund passed on it at, which both returns count from. */
  on: string;
  returnPct: number | null;
  sp500Pct: number | null;
}

interface StockCase {
  name: string | null;
  /** The title of each view that the case rests on, by name, where the view has one. */
  viewTitles: Record<string, string>;
  entry: TrackedCaseRecord;
  /** What `loadPriceSplits` gives for the stock. */
  splits: LedgerSplit[];
  /** The manager's prices in the share units of the day they were written; null when the case has none. */
  written: WrittenScenarios | null;
  /** Null when the case does not pass on the stock. */
  passed: SincePass | null;
}

/** The current version of a stock's case, and how the stock has moved since; null when the stock has no case. */
export async function loadStockCase(
  db: FundDb,
  symbol: string,
  { provider, now }: { provider: MarketProvider; now: Date },
): Promise<StockCase | null> {
  const today = marketToday(now);
  const rows = await versionsOf(db, symbol).limit(1);
  const row = rows.at(0);
  if (row === undefined) return null;
  const [[tracked], name, viewTitles, splits] = await Promise.all([
    trackCases(db, rows, { provider, now, today }),
    loadStockName(db, symbol),
    loadViewTitles(db, row.views),
    loadPriceSplits(db, [symbol]),
  ]);
  const entry = trackedRecord(tracked);
  return {
    name,
    viewTitles,
    entry,
    splits,
    written: entry.scenarios
      ? {
          symbol,
          scenarios: entry.scenarios,
          priceDate: entry.priceDate,
          splits,
        }
      : null,
    passed:
      entry.decision === "pass"
        ? {
            on: entry.priceDate,
            returnPct: entry.returnSinceWrittenPct,
            sp500Pct: entry.sp500ReturnSinceWrittenPct,
          }
        : null,
  };
}

/** The current version of a stock's case as it was written, for a page that shows no price; null when the stock has no case. */
export async function loadWrittenCase(
  db: FundDb,
  symbol: string,
): Promise<CaseRecord | null> {
  const row = (await versionsOf(db, symbol).limit(1)).at(0);
  return row === undefined ? null : caseRecord(row);
}

/** The current version of a stock's case for the page of its full reason, with its scenarios in the share units of today; null when the stock has no case. */
export async function loadStockReason(
  db: FundDb,
  symbol: string,
  { today }: { today: string },
): Promise<{
  entry: ValuedCaseRecord;
  scenarios: ScenariosRecord | null;
} | null> {
  const row = (await versionsOf(db, symbol).limit(1)).at(0);
  if (row === undefined) return null;
  const [entry] = await withExpectedReturns(db, [caseRecord(row)], { today });
  const { scenarios, priceDate } = entry;
  if (!scenarios) return { entry, scenarios: null };
  const splits = await loadPriceSplits(db, [symbol]);
  return {
    entry,
    scenarios: scenariosNow({ symbol, scenarios, priceDate, splits }, today),
  };
}

/** Every version of a stock's case as it was written, newest first, and the titles of the views that they rest on, by name. */
export async function loadStockVersions(
  db: FundDb,
  symbol: string,
  { today }: { today: string },
): Promise<{
  versions: ValuedCaseRecord[];
  viewTitles: Record<string, string>;
}> {
  const rows = await versionsOf(db, symbol);
  const [versions, viewTitles] = await Promise.all([
    withExpectedReturns(db, rows.map(caseRecord), { today }),
    loadViewTitles(
      db,
      rows.flatMap((row) => row.views),
    ),
  ]);
  return { versions, viewTitles };
}

/** How many versions a stock's case has, and how many lines the trade log and the user's notes have on the stock. */
export async function countStockRecords(
  db: FundDb,
  symbol: string,
): Promise<{ versions: number; tradeLogLines: number }> {
  const [[versions], [lines], [notes]] = await Promise.all([
    db
      .select({ n: count() })
      .from(investmentCases)
      .where(eq(investmentCases.symbol, symbol)),
    db
      .select({ n: count() })
      .from(tradeLogEntries)
      .where(eq(tradeLogEntries.symbol, symbol)),
    db
      .select({ n: count() })
      .from(orderNotes)
      .innerJoin(orders, eq(orders.id, orderNotes.orderId))
      .where(eq(orders.symbol, symbol)),
  ]);
  return { versions: versions.n, tradeLogLines: lines.n + notes.n };
}
