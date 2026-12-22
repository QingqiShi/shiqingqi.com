import { count, desc, eq } from "drizzle-orm";
import "server-only";
import type { FundDb } from "#src/db/types.ts";
import {
  scenariosFrom,
  trackedRecord,
  writtenCase,
  type CaseRecord,
  type TrackedCaseRecord,
} from "../decisions/case-record.ts";
import {
  investmentCases,
  type InvestmentCase,
} from "../decisions/decisions-schema.ts";
import { trackCases } from "../decisions/load-current-cases.ts";
import { loadViewTitles } from "../decisions/load-current-views.ts";
import { readRecordPrices } from "../decisions/read-record-prices.ts";
import type { WrittenScenarios } from "../decisions/scenarios-now.ts";
import { orderNotes, orders, tradeLogEntries } from "../fund-schema.ts";
import { loadPriceSplits } from "../ledger/load-price-splits.ts";
import type { LedgerSplit } from "../ledger/replay-ledger.ts";
import { getInstruments } from "../market/get-instruments.ts";
import type { MarketProvider } from "../market/types.ts";
import type { Close } from "../types.ts";
import { loadFundNow, type FundNow } from "./load-fund-state.ts";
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

/** The newest version of a stock's case, or the draft of one. */
async function newestOf(
  db: FundDb,
  symbol: string,
  draft: InvestmentCase | null,
): Promise<InvestmentCase | undefined> {
  return draft?.symbol === symbol
    ? draft
    : (await versionsOf(db, symbol).limit(1)).at(0);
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
  {
    provider,
    now,
    draft,
  }: { provider: MarketProvider; now: Date; draft: InvestmentCase | null },
): Promise<StockCase | null> {
  const today = marketToday(now);
  const row = await newestOf(db, symbol, draft);
  if (row === undefined) return null;
  const [[tracked], name, viewTitles, splits] = await Promise.all([
    trackCases(db, [row], { provider, now, today }),
    loadStockName(db, symbol),
    loadViewTitles(db, row.views),
    loadPriceSplits(db, [symbol]),
  ]);
  const entry = trackedRecord(tracked, today);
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
  draft: InvestmentCase | null,
): Promise<CaseRecord | null> {
  const row = await newestOf(db, symbol, draft);
  return row === undefined ? null : writtenCase(row);
}

/** A case as it was written, for the page of its full reason. */
interface StockReason {
  entry: CaseRecord;
  /** The manager's prices, with the close and the fund that say what they mean now; null when the case has no such prices. */
  valued: {
    written: WrittenScenarios;
    latestClose: Close | null;
    fund: FundNow;
  } | null;
}

/** The current version of a stock's case for the page of its full reason, which shows prices only for a case that has scenarios; null when the stock has no case. */
export async function loadStockReason(
  db: FundDb,
  symbol: string,
  {
    provider,
    now,
    draft,
  }: { provider: MarketProvider; now: Date; draft: InvestmentCase | null },
): Promise<StockReason | null> {
  const row = await newestOf(db, symbol, draft);
  if (row === undefined) return null;
  const entry = writtenCase(row);
  const today = marketToday(now);
  const scenarios = scenariosFrom(row, null, today);
  if (scenarios === null) return { entry, valued: null };
  const [prices, splits, fund] = await Promise.all([
    readRecordPrices(db, {
      symbols: [symbol],
      since: null,
      provider,
      now,
      today,
    }),
    loadPriceSplits(db, [symbol]),
    loadFundNow(db, { today }),
  ]);
  return {
    entry,
    valued: {
      written: { symbol, scenarios, priceDate: row.priceDate, splits },
      latestClose: prices.latest(symbol),
      fund,
    },
  };
}

/** Every version of a stock's case as it was written, newest first, and the titles of the views that they rest on, by name. */
export async function loadStockVersions(
  db: FundDb,
  symbol: string,
): Promise<{ versions: CaseRecord[]; viewTitles: Record<string, string> }> {
  const rows = await versionsOf(db, symbol);
  return {
    versions: rows.map(writtenCase),
    viewTitles: await loadViewTitles(
      db,
      rows.flatMap((row) => row.views),
    ),
  };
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
