import { addTradingDays } from "../market/add-trading-days.ts";
import type { CashEntry } from "../types.ts";
import { derivePortfolio } from "./derive-portfolio.ts";
import type {
  LedgerCashEntry,
  LedgerStart,
  ReplayInput,
} from "./replay-ledger.ts";
import type { DepositShares } from "./shadow-account.ts";
import {
  valueAtPrices,
  type PriceOn,
  type ValuationSplits,
} from "./value-at-prices.ts";

/**
 * The fund's start: the fund restarted with the current team, and its day
 * one is the date of the current team's first session. Its figures are
 * measured from the close before that date, the base, with what the book
 * held then as its initial position. The book itself is not changed.
 */
export interface FundStart {
  /** The date of the current team's first session. */
  date: string;
  /** The last trading day before `date`. */
  baseDate: string;
}

export function fundStartOn(firstSessionDate: string): FundStart {
  return {
    date: firstSessionDate,
    baseDate: addTradingDays(firstSessionDate, -1),
  };
}

/** A fund that has started, with the value of its initial position. */
export interface StartedFund extends FundStart {
  /** Cash plus every holding at the base close, in USD. */
  value: number;
}

export interface FundRecord {
  start: StartedFund;
  /** For `replayLedger`: each lot held at the base close enters the fund at its value then. */
  ledgerStart: LedgerStart;
  /**
   * The money put into the fund, for its return and for the S&P 500's
   * shadow account (`shadowAccount`): the start value, as a deposit at the
   * base close that buys the index at that close, then each deposit or
   * withdrawal dated after the base.
   */
  deposits: (LedgerCashEntry & DepositShares)[];
}

/**
 * The fund's record from `start`: the book at the end of the base date,
 * valued at the closes on or before it (`priceOf`) the way the NAV is, so
 * that the start value is the NAV at the base close and each lot's new cost
 * is its value then. A lot with no close by then keeps its cost.
 * `benchmarkClose` is the S&P 500's close on or before the base date.
 */
export function fundRecord(
  ledger: Omit<ReplayInput, "asOf" | "start"> & {
    cashEntries: readonly (Pick<CashEntry, "date" | "kind" | "amountUsd"> &
      DepositShares)[];
  },
  start: FundStart,
  {
    priceOf,
    splits,
    benchmarkClose,
  }: {
    priceOf: (symbol: string) => PriceOn | undefined;
    splits: ValuationSplits;
    benchmarkClose: number | undefined;
  },
): FundRecord {
  const initial = valueAtPrices(
    derivePortfolio({ ...ledger, asOf: start.baseDate }),
    priceOf,
    splits,
  );
  const costPerShare = new Map(
    initial.positions.flatMap((position) =>
      position.price === null
        ? []
        : position.lots.map(
            (lot, index) =>
              [lot.id, position.lotValues[index] / lot.quantity] as const,
          ),
    ),
  );
  const value = initial.nav;
  return {
    start: { ...start, value },
    ledgerStart: { baseDate: start.baseDate, costPerShare },
    deposits: [
      {
        date: start.baseDate,
        kind: "deposit",
        amountUsd: value,
        benchmarkShares:
          value === 0
            ? 0
            : benchmarkClose === undefined
              ? null
              : value / benchmarkClose,
      },
      ...ledger.cashEntries.filter(
        (entry) => entry.kind === "deposit" && entry.date > start.baseDate,
      ),
    ],
  };
}
