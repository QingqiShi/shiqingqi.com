import { createHash } from "node:crypto";
import "server-only";
import type { FundDb } from "#src/db/types.ts";
import { closeCorrections } from "../fund-schema.ts";
import { addDays } from "../ledger/add-days.ts";
import { DEPOSIT_KEY } from "../ledger/deposit-key.ts";
import { derivePortfolio } from "../ledger/derive-portfolio.ts";
import type { StartedFund } from "../ledger/fund-record.ts";
import { loadFundRecord } from "../ledger/load-fund-record.ts";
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
import { newestCloseOf } from "../market/newest-close-of.ts";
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
  /** The return of the net value (`netOfExpenses`). */
  returnPct: number;
  /** Null when the benchmark cannot be compared (`shadowAccount`). */
  benchmarkPct: number | null;
  /** True for the point for now that `withToday` adds after the last close: the book at the last closes, with the entries and the team's expenses recorded after them. */
  now: boolean;
}

/** The return of `value` on the money put in, in percent; zero while nothing is put in. */
function returnOn(value: number, invested: number): number {
  return invested === 0 ? 0 : (value / invested - 1) * 100;
}

/** The closes, plus a point for now when entries recorded after the last close changed the book or the team's expenses. */
function withToday(
  series: readonly NavPoint[],
  now: { date: string; nav: number; cash: number; invested: number },
  expenses: readonly DatedExpense[],
): readonly (NavPoint & { now: boolean })[] {
  const closes = series.map((point) => ({ ...point, now: false }));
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
  return [
    ...closes,
    { date, nav, cash, invested, benchmark: last.benchmark, now: true },
  ];
}

/** The fund at its last closes. It takes no close before them to know. */
export interface FundNow {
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
  /** The account's starting deposit; null while the account has no cash. The fund's record starts at `start`, not here. */
  deposit: CashEntry | null;
  /** The fund's start and the value of its initial position; null before the start. */
  start: StartedFund | null;
  portfolio: ValuedPortfolio;
  /** The team's expenses from the start up to today, in USD. They are not in the book's cash. */
  teamExpenses: number;
  /** The date of the newest close; null when there is none. */
  newestClose: string | null;
  /** The money put into the fund, the start value first and later withdrawals taken off (`shadowAccount`), in USD; null before the start. */
  invested: number | null;
  /** The return of the fund's net value on the money put in, the start value first, in percent; null before the start. */
  returnPct: number | null;
  /** Changes when a record that the figures come from changes: a fill, a cash entry, a split, a spin-off, a close correction, the team's expenses or the fund's start. */
  bookStamp: string;
}

export interface FundState extends FundNow {
  /** The closes from just before the fund's start, as traded on each date, oldest first. */
  bars: MarketClosesBySymbol;
  /** The NAV and the S&P 500 at each close from the base close (`FundStart`), plus a point for now when the book or the team's expenses changed after the last close; empty before the start. */
  history: HistoryPoint[];
  /** The return of the S&P 500 shadow account on the same money, in percent. Null when there is no close yet or the fund cannot be compared. */
  benchmarkReturnPct: number | null;
  /** False when a deposit has no benchmark shares recorded, so the fund cannot be compared with the S&P 500. */
  benchmarkComparable: boolean;
}

function stampOf(records: Record<string, readonly object[]>): string {
  const lines = Object.entries(records)
    .flatMap(([kind, rows]) => rows.map((row) => kind + JSON.stringify(row)))
    .sort();
  return createHash("sha256").update(lines.join("\n")).digest("base64url");
}

/** Reads the book and the closes, and values the book at the last ones. `history` reads every close from the fund's start on, and not only the last. */
async function readFund(
  db: FundDb,
  { today, history }: { today: string; history: boolean },
) {
  const [instruments, ledger, unconfirmedSplits, corrections] =
    await Promise.all([
      getInstruments(db),
      loadLedger(db),
      loadUnconfirmedSplits(db, { asOf: today }),
      db.select().from(closeCorrections),
    ]);
  const { fills, splits, spinOffs, cashEntries } = ledger;
  const deposit = cashEntries.find((entry) => entry.dedupeKey === DEPOSIT_KEY);
  const valuationSplits = { confirmed: splits, unconfirmed: unconfirmedSplits };
  const record = await loadFundRecord(db, ledger, valuationSplits);
  const start = record?.start ?? null;
  const [bars, expenses] = await Promise.all([
    getCloses(db, valuedSymbols(ledger), {
      before: addDays(today, 1),
      ...(start === null || !history
        ? { tradingDays: 1 }
        : { from: priceWindowStart(start.baseDate) }),
    }),
    start === null ? [] : loadExpensesByDate(db, { from: start.date }),
  ]);
  const portfolio = valueAtPrices(
    derivePortfolio({ ...ledger, asOf: today, start: record?.ledgerStart }),
    (symbol) => {
      const last = bars.get(symbol)?.at(-1);
      return last && { price: last.close, date: last.date };
    },
    valuationSplits,
  );
  const account =
    record === null ? null : shadowAccount(record.deposits, today);
  const teamExpenses = expensesThrough(expenses, today);
  const now: FundNow = {
    today,
    instruments,
    fills,
    splits,
    spinOffs,
    unconfirmedSplits,
    deposit: deposit ?? null,
    start,
    portfolio,
    teamExpenses,
    newestClose: newestCloseOf(bars),
    invested: account?.invested ?? null,
    returnPct:
      account === null || account.invested === 0
        ? null
        : returnOn(
            netOfExpenses(portfolio.nav, teamExpenses),
            account.invested,
          ),
    bookStamp: stampOf({
      fill: fills,
      cash: cashEntries,
      split: splits,
      spinOff: spinOffs,
      correction: corrections,
      expense: expenses,
      start: start === null ? [] : [start],
    }),
  };
  return { now, cashEntries, record, account, bars, expenses };
}

/** The fund today, valued at the last closes, for a page or a tool that shows no line and no comparison with the S&P 500. Its figures are those of `loadFundState`. */
export async function loadFundNow(
  db: FundDb,
  { today = marketToday() }: { today?: string } = {},
): Promise<FundNow> {
  return (await readFund(db, { today, history: false })).now;
}

/**
 * Everything the pages share about the fund today: the book, the portfolio
 * valued at the last closes, and, from the fund's start (`FundStart`), its
 * return against the S&P 500, all in USD. Every page reads it, or the part
 * of it in `loadFundNow`, so the figures on each tab agree.
 */
export async function loadFundState(
  db: FundDb,
  { today = marketToday() }: { today?: string } = {},
): Promise<FundState> {
  const { now, cashEntries, record, account, bars, expenses } = await readFund(
    db,
    { today, history: true },
  );
  const { fills, splits, spinOffs, unconfirmedSplits, portfolio } = now;
  const history =
    record === null || account === null
      ? []
      : withToday(
          navSeries({
            fills,
            splits,
            unconfirmedSplits,
            spinOffs,
            cashEntries,
            deposits: record.deposits,
            bars,
            from: record.start.baseDate,
            to: today,
          }),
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
            returnPct: returnOn(
              netOfExpenses(point.nav, pointExpenses),
              point.invested,
            ),
            benchmarkPct:
              point.benchmark === null
                ? null
                : returnOn(point.benchmark, point.invested),
          };
        });
  return {
    ...now,
    bars,
    history,
    benchmarkReturnPct: history.at(-1)?.benchmarkPct ?? null,
    benchmarkComparable: account === null || account.shares !== null,
  };
}
