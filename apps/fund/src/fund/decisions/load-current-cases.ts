import { and, asc, desc, eq, inArray, isNotNull } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import type { LedgerSplit } from "../ledger/replay-ledger.ts";
import { getSplits, type MarketSplit } from "../market/get-splits.ts";
import type { MarketProvider } from "../market/types.ts";
import { splitRatio } from "../orders/order-units.ts";
import { BENCHMARK_SYMBOL } from "../trading-terms.ts";
import { changePct } from "./annualised-return-pct.ts";
import { investmentCases, type InvestmentCase } from "./decisions-schema.ts";
import { readRecordPrices, type RecordPrices } from "./read-record-prices.ts";

/** What tracking a case version since it was written needs of it. */
type TrackableCase = Pick<
  InvestmentCase,
  "symbol" | "priceAtWriting" | "priceDate"
>;

/** A case version with how its stock and the S&P 500 have moved since it was written. */
export interface TrackedCase<Row extends TrackableCase = InvestmentCase> {
  row: Row;
  latest: { close: number; date: string } | null;
  /** `latest` in the share units of the day the case was written, so that it compares with the case's prices across a split. */
  latestInUnitsWritten: number | null;
  /** The splits of its stock since the case was written. */
  splitsSince: readonly LedgerSplit[];
  returnSinceWrittenPct: number | null;
  sp500ReturnSinceWrittenPct: number | null;
}

function tracked<Row extends TrackableCase>(
  row: Row,
  prices: RecordPrices,
  splits: readonly MarketSplit[],
): TrackedCase<Row> {
  const latest = prices.latest(row.symbol);
  const latestInUnitsWritten =
    latest === null
      ? null
      : latest.close *
        splitRatio(splits, row.symbol, row.priceDate, latest.date);
  const benchmarkThen = prices.benchmarkOn(row.priceDate);
  const benchmarkNow = prices.latest(BENCHMARK_SYMBOL);
  return {
    row,
    latest,
    latestInUnitsWritten,
    splitsSince: splits
      .filter(
        ({ symbol, date }) => symbol === row.symbol && date > row.priceDate,
      )
      .map(({ symbol, date, numerator, denominator }) => ({
        symbol,
        date,
        numerator,
        denominator,
      })),
    returnSinceWrittenPct: changePct(row.priceAtWriting, latestInUnitsWritten),
    sp500ReturnSinceWrittenPct: changePct(
      benchmarkThen?.close,
      benchmarkNow?.close,
    ),
  };
}

interface ReadDeps {
  provider: MarketProvider;
  now: Date;
  today: string;
}

/** Each case version with how its stock and the S&P 500 have moved since it was written. */
export async function trackCases<Row extends TrackableCase>(
  db: FundDb,
  rows: readonly Row[],
  deps: ReadDeps,
): Promise<TrackedCase<Row>[]> {
  if (rows.length === 0) return [];
  const since = rows.reduce(
    (earliest, row) => (row.priceDate < earliest ? row.priceDate : earliest),
    rows[0].priceDate,
  );
  const symbols = [...new Set(rows.map((row) => row.symbol))];
  const prices = await readRecordPrices(db, { symbols, since, ...deps });
  const splits = await getSplits(db, symbols);
  return rows.map((row) => tracked(row, prices, splits));
}

/** The current case of every stock: the newest version of each symbol, ordered by symbol. */
export async function loadCurrentCases(
  db: FundDb,
  deps: ReadDeps,
): Promise<TrackedCase[]> {
  const rows = await db
    .selectDistinctOn([investmentCases.symbol])
    .from(investmentCases)
    .orderBy(asc(investmentCases.symbol), desc(investmentCases.version));
  return trackCases(db, rows, deps);
}

/** Every version of one stock's case, newest first. */
export async function loadCaseHistory(
  db: FundDb,
  symbol: string,
  deps: ReadDeps,
): Promise<TrackedCase[]> {
  const rows = await db
    .select()
    .from(investmentCases)
    .where(eq(investmentCases.symbol, symbol.trim().toUpperCase()))
    .orderBy(desc(investmentCases.version));
  return trackCases(db, rows, deps);
}

/** The current case of each of `symbols`, by symbol. A transaction can call it. */
export async function currentCasesOf(
  db: FundDb,
  symbols: readonly string[],
): Promise<Map<string, InvestmentCase>> {
  if (symbols.length === 0) return new Map();
  const rows = await db
    .selectDistinctOn([investmentCases.symbol])
    .from(investmentCases)
    .where(inArray(investmentCases.symbol, symbols))
    .orderBy(asc(investmentCases.symbol), desc(investmentCases.version));
  return new Map(rows.map((row) => [row.symbol, row]));
}

/**
 * The main risk of each of `symbols` that has one, by symbol: that of its
 * newest version that names a main risk, which is its newest case to own
 * unless older versions of other kinds name one too. A stock whose current
 * case no longer says own keeps the main risk it was bought under. A
 * transaction can call it.
 */
export async function mainRisksOf(
  db: FundDb,
  symbols: readonly string[],
): Promise<Map<string, string>> {
  if (symbols.length === 0) return new Map();
  const rows = await db
    .selectDistinctOn([investmentCases.symbol], {
      symbol: investmentCases.symbol,
      mainRisk: investmentCases.mainRisk,
    })
    .from(investmentCases)
    .where(
      and(
        inArray(investmentCases.symbol, symbols),
        isNotNull(investmentCases.mainRisk),
      ),
    )
    .orderBy(asc(investmentCases.symbol), desc(investmentCases.version));
  return new Map(
    rows.flatMap(({ symbol, mainRisk }) =>
      mainRisk === null ? [] : [[symbol, mainRisk] as const],
    ),
  );
}
