import { createHash } from "node:crypto";
import "server-only";
import type { FundDb } from "#src/db/types.ts";
import { closeCorrections } from "../fund-schema.ts";
import { addDays } from "../ledger/add-days.ts";
import { DEPOSIT_KEY } from "../ledger/deposit-key.ts";
import { derivePortfolio } from "../ledger/derive-portfolio.ts";
import { loadLedger } from "../ledger/load-ledger.ts";
import { loadUnconfirmedSplits } from "../ledger/load-unconfirmed-splits.ts";
import { navSeries, type NavPoint } from "../ledger/nav-series.ts";
import { priceWindowStart } from "../ledger/price-window-start.ts";
import type { LedgerSplit } from "../ledger/replay-ledger.ts";
import { shadowAccount } from "../ledger/shadow-account.ts";
import type { UnconfirmedSplit } from "../ledger/unconfirmed-splits.ts";
import { valueAtPrices } from "../ledger/value-at-prices.ts";
import { valuedSymbols } from "../ledger/valued-symbols.ts";
import { getCloses, type MarketClosesBySymbol } from "../market/get-closes.ts";
import { getInstruments } from "../market/get-instruments.ts";
import {
  expensesThrough,
  loadExpensesByDate,
  type DatedExpense,
} from "../team-expenses/load-expenses-by-date.ts";
import { netOfExpenses } from "../team-expenses/net-of-expenses.ts";
import type {
  CashEntry,
  Fill,
  Instrument,
  SpinOff,
  ValuedPortfolio,
} from "../types.ts";
import { marketToday } from "./market-today.ts";

/** The fund at one close, with its return and the benchmark's return on the money put in, in percent. */
export interface HistoryPoint extends NavPoint {
  /** The team's expenses up to the date. */
  teamExpenses: number;
  cashWeightPct: number;
  /** The return of the net value (`netOfExpenses`). */
  returnPct: number;
  /** Null when the benchmark cannot be compared (`shadowAccount`). */
  benchmarkPct: number | null;
}

function percentOf(value: number, whole: number): number {
  return whole === 0 ? 0 : (value / whole) * 100;
}

/** The closes, plus a point for now when entries recorded after the last close changed the book or the team's expenses. */
function withToday(
  closes: readonly NavPoint[],
  now: { date: string; nav: number; cash: number; invested: number },
  expenses: readonly DatedExpense[],
): readonly NavPoint[] {
  const last = closes.at(-1);
  if (
    last === undefined ||
    last.date >= now.date ||
    (last.nav === now.nav &&
      last.cash === now.cash &&
      expensesThrough(expenses, last.date) ===
        expensesThrough(expenses, now.date))
  ) {
    return closes;
  }
  const { date, nav, cash, invested } = now;
  return [...closes, { date, nav, cash, invested, benchmark: last.benchmark }];
}

export interface FundState {
  /** Today's date in New York, the exchange's time zone. */
  today: string;
  instruments: Instrument[];
  fills: Fill[];
  /** The splits the user confirmed. */
  splits: LedgerSplit[];
  /** The spin-offs the user recorded, oldest first. */
  spinOffs: SpinOff[];
  /** Splits in the price data that the user has not confirmed, on shares the fund held. */
  unconfirmedSplits: UnconfirmedSplit[];
  /** The starting deposit; null before the fund has started. */
  deposit: CashEntry | null;
  portfolio: ValuedPortfolio;
  /** The team's expenses up to today, in USD. They are not in the book's cash. */
  teamExpenses: number;
  /** The closes that were loaded, as traded on each date, oldest first. */
  bars: MarketClosesBySymbol;
  /** The NAV and the S&P 500 at each close since the start, plus a point for now when the book or the team's expenses changed after the last close. */
  history: HistoryPoint[];
  /** The return of the fund's net value on the money put in, in percent; null before the start. */
  returnPct: number | null;
  /** The return of the S&P 500 shadow account on the same money, in percent. Null when there is no close yet or the fund cannot be compared. */
  benchmarkReturnPct: number | null;
  /** False when a deposit has no benchmark shares recorded, so the fund cannot be compared with the S&P 500. */
  benchmarkComparable: boolean;
  /** Changes when a record that the figures come from changes: a fill, a cash entry, a split, a spin-off, a close correction or the team's expenses. */
  bookStamp: string;
}

function stampOf(records: Record<string, readonly object[]>): string {
  const lines = Object.entries(records)
    .flatMap(([kind, rows]) => rows.map((row) => kind + JSON.stringify(row)))
    .sort();
  return createHash("sha256").update(lines.join("\n")).digest("base64url");
}

/**
 * Everything the pages share about the fund today: the book, the portfolio
 * valued at the last closes, and its return against the S&P 500, all in
 * USD. Every page reads it, so the figures on each tab agree.
 */
export async function loadFundState(
  db: FundDb,
  { today = marketToday() }: { today?: string } = {},
): Promise<FundState> {
  const tomorrow = addDays(today, 1);
  const [instruments, ledger, unconfirmedSplits, corrections, expenses] =
    await Promise.all([
      getInstruments(db),
      loadLedger(db),
      loadUnconfirmedSplits(db, { asOf: today }),
      db.select().from(closeCorrections),
      loadExpensesByDate(db),
    ]);
  const { fills: fillRows, splits, spinOffs, cashEntries: cashRows } = ledger;
  const deposit = cashRows.find((entry) => entry.dedupeKey === DEPOSIT_KEY);
  const startedOn = deposit?.date ?? null;
  const derived = derivePortfolio({ ...ledger, asOf: today });
  const bars = await getCloses(db, valuedSymbols(ledger), {
    before: tomorrow,
    ...(startedOn === null
      ? { tradingDays: 1 }
      : { from: priceWindowStart(startedOn) }),
  });
  const portfolio = valueAtPrices(
    derived,
    (symbol) => {
      const last = bars.get(symbol)?.at(-1);
      return last && { price: last.close, date: last.date };
    },
    { confirmed: splits, unconfirmed: unconfirmedSplits },
  );
  const closes =
    deposit === undefined
      ? []
      : navSeries({
          fills: fillRows,
          splits,
          unconfirmedSplits,
          spinOffs,
          cashEntries: cashRows,
          bars,
          from: deposit.date,
          to: today,
        });
  const account = shadowAccount(cashRows, today);
  const teamExpenses = expensesThrough(expenses, today);
  const history =
    deposit === undefined
      ? []
      : withToday(
          closes,
          {
            date: today,
            nav: portfolio.nav,
            cash: portfolio.cash,
            invested: account.invested,
          },
          expenses,
        ).map((point) => {
          const pointExpenses = expensesThrough(expenses, point.date);
          return {
            ...point,
            teamExpenses: pointExpenses,
            cashWeightPct: percentOf(point.cash, point.nav),
            returnPct:
              percentOf(
                netOfExpenses(point.nav, pointExpenses),
                point.invested,
              ) - 100,
            benchmarkPct:
              point.benchmark === null
                ? null
                : percentOf(point.benchmark, point.invested) - 100,
          };
        });
  const last = history.at(-1);
  return {
    today,
    instruments,
    fills: fillRows,
    splits,
    spinOffs,
    unconfirmedSplits,
    deposit: deposit ?? null,
    portfolio,
    teamExpenses,
    bars,
    history,
    returnPct:
      deposit === undefined || account.invested === 0
        ? null
        : (netOfExpenses(portfolio.nav, teamExpenses) / account.invested - 1) *
          100,
    benchmarkReturnPct: last?.benchmarkPct ?? null,
    benchmarkComparable: account.shares !== null,
    bookStamp: stampOf({
      fill: fillRows,
      cash: cashRows,
      split: splits,
      spinOff: spinOffs,
      correction: corrections,
      expense: expenses,
    }),
  };
}
