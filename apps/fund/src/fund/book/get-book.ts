import type { FundDb } from "#src/db/types.ts";
import { benchmarkValueOn } from "../ledger/benchmark-value-on.ts";
import { derivePortfolio } from "../ledger/derive-portfolio.ts";
import { loadFundRecord } from "../ledger/load-fund-record.ts";
import { loadLedger } from "../ledger/load-ledger.ts";
import { loadUnconfirmedSplits } from "../ledger/load-unconfirmed-splits.ts";
import { loadWaitingDividends } from "../ledger/load-waiting-dividends.ts";
import { navSeries, type NavPoint } from "../ledger/nav-series.ts";
import { priceWindowStart } from "../ledger/price-window-start.ts";
import { roundCents } from "../ledger/round-cents.ts";
import { shadowAccount } from "../ledger/shadow-account.ts";
import type { UnconfirmedSplit } from "../ledger/unconfirmed-splits.ts";
import { valueAtPrices } from "../ledger/value-at-prices.ts";
import { valuedSymbols } from "../ledger/valued-symbols.ts";
import type { WaitingDividend } from "../ledger/waiting-dividends.ts";
import { getCloses } from "../market/get-closes.ts";
import { getInstruments } from "../market/get-instruments.ts";
import { loadExpensesThrough } from "../team-expenses/load-expenses-by-date.ts";
import { netOfExpenses } from "../team-expenses/net-of-expenses.ts";
import { BENCHMARK_SYMBOL, TRADING_TERMS } from "../trading-terms.ts";
import type { Lot } from "../types.ts";

export interface BookPosition {
  symbol: string;
  name: string | null;
  sector: string | null;
  quantity: number;
  /** Shares whose 30-day minimum holding period has ended by `date`. */
  sellableQuantity: number;
  /** A lot that the fund held at its start counts at its value at the close before the start, and a lot bought since at its fill. */
  cost: number;
  /** The last close before `date`, as traded then; null when none is stored, and then `marketValue` is the cost. */
  price: number | null;
  priceDate: string | null;
  marketValue: number;
  weightPct: number;
  unrealisedPnl: number;
  /** Oldest first; a lot may be sold from `sellableOn`. */
  lots: (Omit<Lot, "id"> & { marketValue: number })[];
  /** Set when a spin-off on `date` gave this stock for shares of `parent`. Those lots keep the dates of the parent's lots. */
  fromSpinOff?: { parent: string; date: string };
  /** Explains what `fromSpinOff` or a missing price means for this position. */
  note?: string;
  /** Set only while a split of the stock waits for the user's confirmation. It says which share units each count is in. */
  unconfirmedSplitNote?: string;
}

export interface AgentBook {
  /** The trading day the book is for: positions and cash as at its open, valued at the closes before it. */
  date: string;
  /** The fund's start (`FundStart`); null before it. */
  startedOn: string | null;
  /** The value of the fund's initial position at the close before `startedOn`. */
  startValue: number | null;
  /** Cash from fills, the deposit, splits and spin-offs, and the dividends that the user recorded. An expected dividend never counts. */
  cash: number;
  /** Since the start, after commissions. A lot held at the start counts from its close before the start. */
  realisedPnl: number;
  /** Commissions paid on every fill since the start. */
  fees: number;
  dividends: {
    /** Dividends since the start that the user recorded as received in cash. `net` is `gross` less the US withholding tax. */
    received: { gross: number; taxWithheld: number; net: number };
    /** Dividends that the data says are owed on shares the fund held. They are not in cash until the user records them. */
    expected: WaitingDividend[];
  };
  /**
   * Splits in the market data, on shares the fund held, that the user has
   * not confirmed. The book applies a split only when the user confirms
   * what the broker shows; until then the share counts are those before
   * the split.
   */
  unconfirmedSplits: UnconfirmedSplit[];
  nav: number;
  cashWeightPct: number;
  positions: BookPosition[];
  /** The team's expenses from the start up to the end of `asOf`, in USD. They are not in `cash`. */
  teamExpenses: number;
  netValue: number;
  /** The return of the net value on the money put in (the start value, then the deposits after it), in percent; null before the start. */
  returnPct: number | null;
  /** The return, in percent, of a shadow account that put the same money into the S&P 500 (`shadowAccount`), at its last close before `date`. Null before the start, or when a deposit has no benchmark shares or no close is stored. */
  benchmarkReturnPct: number | null;
  /** The NAV and the S&P 500 at each close from the close before the start; present only when `history` is set and the fund has started. */
  history?: NavPoint[];
}

/**
 * The book as the agents see it, in USD: what the fund holds at the open of
 * `date`, valued at the closes before `date`. With `asOf`, it shows what
 * the fund holds at the end of the `asOf` day instead. The book as of now
 * is `asOf` today with `date` tomorrow, as the site shows it.
 */
export async function getBook(
  db: FundDb,
  {
    date,
    asOf = date,
    history = false,
  }: { date: string; asOf?: string; history?: boolean },
): Promise<AgentBook> {
  const ledger = await loadLedger(db);
  const { splits, spinOffs, cashEntries: cashRows } = ledger;
  const unconfirmedSplits = await loadUnconfirmedSplits(db, { asOf });
  const valuationSplits = { confirmed: splits, unconfirmed: unconfirmedSplits };
  const record = await loadFundRecord(db, ledger, valuationSplits);
  const startedOn = record?.start.date ?? null;
  const teamExpenses = await loadExpensesThrough(db, {
    startedOn,
    date: asOf,
  });
  const portfolio = derivePortfolio({
    ...ledger,
    asOf,
    start: record?.ledgerStart,
  });
  const instruments = await getInstruments(db, {
    symbols: portfolio.positions.map((position) => position.symbol),
  });
  const bars = await getCloses(db, valuedSymbols(ledger), {
    before: date,
    ...(record === null || !history
      ? { tradingDays: 1 }
      : { from: priceWindowStart(record.start.baseDate) }),
  });
  const valued = valueAtPrices(
    portfolio,
    (symbol) => {
      const last = bars.get(symbol)?.at(-1);
      return last && { price: last.close, date: last.date };
    },
    valuationSplits,
  );
  const bySymbol = new Map(instruments.map((i) => [i.symbol, i]));
  const expected = await loadWaitingDividends(db, { asOf });
  const points =
    history && record !== null
      ? navSeries({
          fills: ledger.fills,
          splits,
          unconfirmedSplits,
          spinOffs,
          cashEntries: cashRows,
          deposits: record.deposits,
          bars,
          from: record.start.baseDate,
          to: date,
        })
      : undefined;
  const { invested, shares } = shadowAccount(record?.deposits ?? [], asOf);
  const benchmark = benchmarkValueOn(
    shares,
    bars.get(BENCHMARK_SYMBOL) ?? [],
    date,
  );
  const netValue = netOfExpenses(valued.nav, teamExpenses);
  return {
    date,
    startedOn,
    startValue: record?.start.value ?? null,
    cash: valued.cash,
    realisedPnl: valued.realisedPnl,
    fees: valued.fees,
    dividends: {
      received: {
        gross: roundCents(valued.dividends + valued.dividendTaxWithheld),
        taxWithheld: valued.dividendTaxWithheld,
        net: valued.dividends,
      },
      expected,
    },
    unconfirmedSplits,
    nav: valued.nav,
    cashWeightPct: valued.cashWeightPct,
    teamExpenses,
    netValue,
    positions: valued.positions.map((position) => {
      const instrument = bySymbol.get(position.symbol);
      const fromSpinOff = position.lots.find((lot) => lot.spinOff)?.spinOff;
      const notes = [
        fromSpinOff === undefined
          ? ""
          : `A spin-off of ${fromSpinOff.parent} on ${fromSpinOff.date} gave these shares. Each lot from it keeps the dates of the ${fromSpinOff.parent} lot it came from, so it has the same ${String(TRADING_TERMS.minHoldDays)}-day minimum holding period.`,
        position.price === null
          ? `No close of ${position.symbol} is stored before ${date}, so the position is valued at its cost. Ask for the prices of ${position.symbol}: that fetches any that are not stored.`
          : "",
      ].filter(Boolean);
      return {
        symbol: position.symbol,
        name: instrument?.name ?? null,
        sector: instrument?.sector ?? null,
        quantity: position.quantity,
        sellableQuantity: position.sellableQuantity,
        cost: position.cost,
        price: position.price,
        priceDate: position.priceDate,
        marketValue: position.marketValue,
        weightPct: position.weightPct,
        unrealisedPnl: position.unrealisedPnl,
        lots: position.lots.map(({ id: _id, ...lot }, index) => ({
          ...lot,
          marketValue: position.lotValues[index],
        })),
        ...(fromSpinOff === undefined ? {} : { fromSpinOff }),
        ...(notes.length === 0 ? {} : { note: notes.join(" ") }),
        ...(position.unconfirmedSplits.length === 0
          ? {}
          : {
              unconfirmedSplitNote: position.unconfirmedSplits
                .map(
                  (split) =>
                    `A ${String(split.numerator)}-for-${String(split.denominator)} split on ${split.date} has not been applied to the holdings yet. Lots opened before ${split.date} are still counted in shares from before the split, and so are the share counts of the position. A lot opened on or after ${split.date} is counted in shares from after the split. A price dated on or after ${split.date} is in shares from after the split, so the market value values each older lot at its share count times the ratio.`,
                )
                .join(" "),
            }),
      };
    }),
    returnPct:
      record === null || invested === 0
        ? null
        : (netValue / invested - 1) * 100,
    benchmarkReturnPct:
      record === null || invested === 0 || benchmark === null
        ? null
        : (benchmark / invested - 1) * 100,
    ...(points === undefined ? {} : { history: points }),
  };
}
