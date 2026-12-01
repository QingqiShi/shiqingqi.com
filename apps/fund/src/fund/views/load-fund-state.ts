import "server-only";
import type { FundDb } from "#src/db/types.ts";
import { BENCHMARK_SYMBOL } from "../guardrails.ts";
import { addDays } from "../ledger/add-days.ts";
import { DEPOSIT_KEY } from "../ledger/book-starting-deposit.ts";
import { derivePortfolio } from "../ledger/derive-portfolio.ts";
import { loadLedger } from "../ledger/load-ledger.ts";
import { loadWaitingSplits } from "../ledger/load-waiting-splits.ts";
import { navSeries, type NavPoint } from "../ledger/nav-series.ts";
import { priceWindowStart } from "../ledger/price-window-start.ts";
import type { LedgerSplit } from "../ledger/replay-ledger.ts";
import { valueAtPrices } from "../ledger/value-at-prices.ts";
import type { WaitingSplit } from "../ledger/waiting-splits.ts";
import { getBars, type MarketBarsBySymbol } from "../market/get-bars.ts";
import { getInstruments } from "../market/get-instruments.ts";
import type {
  CashEntry,
  Fill,
  Instrument,
  SpinOff,
  ValuedPortfolio,
} from "../types.ts";
import { marketToday } from "./market-today.ts";

export interface FundState {
  /** Today's date in New York, where the market is. */
  today: string;
  instruments: Instrument[];
  fills: Fill[];
  /** The splits the owner confirmed. */
  splits: LedgerSplit[];
  /** The spin-offs the owner recorded, oldest first. */
  spinOffs: SpinOff[];
  /** Splits of the data on held shares that wait for the owner's confirmation. */
  waitingSplits: WaitingSplit[];
  /** The starting deposit; null before the fund has started. */
  deposit: CashEntry | null;
  portfolio: ValuedPortfolio;
  /** The closes it loaded, as traded on each date, oldest first. */
  bars: MarketBarsBySymbol;
  /** The NAV and the S&P 500 at each close since the start. */
  history: NavPoint[];
  /** The fund's return since the start, in percent; null before the start. */
  returnPct: number | null;
  /** The S&P 500's return over the same days, in percent. */
  benchmarkReturnPct: number | null;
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
  const [instruments, ledger, waitingSplits] = await Promise.all([
    getInstruments(db),
    loadLedger(db),
    loadWaitingSplits(db, { asOf: today }),
  ]);
  const { fills: fillRows, splits, spinOffs, cashEntries: cashRows } = ledger;
  const deposit = cashRows.find((entry) => entry.dedupeKey === DEPOSIT_KEY);
  const startedOn = deposit?.date ?? null;
  const derived = derivePortfolio({ ...ledger, asOf: today });
  const bars = await getBars(db, [...ledger.heldSymbols, BENCHMARK_SYMBOL], {
    before: tomorrow,
    ...(startedOn === null
      ? { sessions: 1 }
      : { from: priceWindowStart(startedOn) }),
  });
  const portfolio = valueAtPrices(
    derived,
    (symbol) => {
      const last = bars.get(symbol)?.at(-1);
      return last && { price: last.close, date: last.date };
    },
    { confirmed: splits, waiting: waitingSplits },
  );
  const history =
    startedOn === null
      ? []
      : navSeries({
          fills: fillRows,
          splits,
          waitingSplits,
          spinOffs,
          cashEntries: cashRows,
          bars,
          from: startedOn,
          to: today,
        });
  const first = history.at(0);
  const last = history.at(-1);
  return {
    today,
    instruments,
    fills: fillRows,
    splits,
    spinOffs,
    waitingSplits,
    deposit: deposit ?? null,
    portfolio,
    bars,
    history,
    returnPct:
      deposit === undefined || deposit.amountUsd === 0
        ? null
        : (portfolio.nav / deposit.amountUsd - 1) * 100,
    benchmarkReturnPct:
      first === undefined || last === undefined || first.benchmark === 0
        ? null
        : (last.benchmark / first.benchmark - 1) * 100,
  };
}
