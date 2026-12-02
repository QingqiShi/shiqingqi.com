import type { FundDb } from "#src/db/types.ts";
import { GUARDRAILS } from "../guardrails.ts";
import { DEPOSIT_KEY } from "../ledger/book-starting-deposit.ts";
import { derivePortfolio } from "../ledger/derive-portfolio.ts";
import { loadLedger } from "../ledger/load-ledger.ts";
import { loadWaitingDividends } from "../ledger/load-waiting-dividends.ts";
import { loadWaitingSplits } from "../ledger/load-waiting-splits.ts";
import { navSeries, type NavPoint } from "../ledger/nav-series.ts";
import { priceWindowStart } from "../ledger/price-window-start.ts";
import { roundCents } from "../ledger/round-cents.ts";
import { valueAtPrices } from "../ledger/value-at-prices.ts";
import { valuedSymbols } from "../ledger/valued-symbols.ts";
import type { WaitingDividend } from "../ledger/waiting-dividends.ts";
import type { WaitingSplit } from "../ledger/waiting-splits.ts";
import { getBars } from "../market/get-bars.ts";
import { getInstruments } from "../market/get-instruments.ts";
import type { CashEntry, Lot } from "../types.ts";

export interface BookPosition {
  symbol: string;
  name: string | null;
  sector: string | null;
  quantity: number;
  /** Shares whose 30-day hold has ended by `date`. */
  sellableQuantity: number;
  cost: number;
  /** The last close before `date`, as traded then; null when none is stored, and then `marketValue` is the cost. */
  price: number | null;
  priceDate: string | null;
  marketValue: number;
  weightPct: number;
  unrealisedPnl: number;
  /** Oldest first; a lot may be sold from `unlockOn`. */
  lots: (Omit<Lot, "id"> & { marketValue: number })[];
  /** Set when a spin-off on shares of `parent` on `date` gave shares of this stock; those lots keep the dates of the parent's lots. */
  fromSpinOff?: { parent: string; date: string };
  /** True when the stock is not in the universe: the fund may sell these shares but cannot buy more. */
  sellOnly?: true;
  /** Says what `fromSpinOff`, `sellOnly` or a missing price mean for this position. */
  note?: string;
  /** Only while a split of the stock waits for the owner's confirmation: which units the shares are in. */
  waitingSplitNote?: string;
}

export interface SeatBook {
  /** The session the book is for: positions and cash at its open, prices of the closes before it. */
  date: string;
  startedOn: string | null;
  deposit: Pick<
    CashEntry,
    "date" | "amountUsd" | "gbpAmount" | "gbpUsd"
  > | null;
  /** From fills, the deposit, split and spin-off cash and the dividends the owner recorded; never from an expected dividend. */
  cash: number;
  /** After commissions. */
  realisedPnl: number;
  /** Commissions paid on every fill. */
  fees: number;
  dividends: {
    /** Recorded by the owner and in cash: `net` is `gross` less the US withholding tax. */
    received: { gross: number; taxWithheld: number; net: number };
    /** Owed by the data on shares the fund held, but not in cash until the owner records them. */
    expected: WaitingDividend[];
  };
  /**
   * Splits of the data on shares the fund held that the owner has not
   * confirmed. The book has a split only when the owner confirms what the
   * broker shows; until then the shares are the count before it.
   */
  waitingSplits: WaitingSplit[];
  nav: number;
  cashWeightPct: number;
  positions: BookPosition[];
  /** The fund's return since the start, in percent. */
  returnPct: number | null;
  /** The S&P 500's return over the same sessions, in percent; only with `history`. */
  benchmarkReturnPct: number | null;
  /** The NAV and the S&P 500 at each close since the start, when asked for. */
  history?: NavPoint[];
}

/**
 * The book as the seats see it, in USD: what the fund holds at the open of
 * `date`, valued at the closes before it; with `asOf`, what it holds at the
 * end of that day instead (the book as of now is `asOf` today with `date`
 * tomorrow, as the site shows it).
 */
export async function getBook(
  db: FundDb,
  {
    date,
    asOf = date,
    history = false,
  }: { date: string; asOf?: string; history?: boolean },
): Promise<SeatBook> {
  const ledger = await loadLedger(db);
  const { splits, spinOffs, cashEntries: cashRows } = ledger;
  const instruments = await getInstruments(db);
  const waitingSplits = await loadWaitingSplits(db, { asOf });
  const deposit = cashRows.find((entry) => entry.dedupeKey === DEPOSIT_KEY);
  const startedOn = deposit?.date ?? null;
  const portfolio = derivePortfolio({ ...ledger, asOf });
  const bars = await getBars(db, valuedSymbols(ledger), {
    before: date,
    ...(startedOn === null || !history
      ? { sessions: 1 }
      : { from: priceWindowStart(startedOn) }),
  });
  const valued = valueAtPrices(
    portfolio,
    (symbol) => {
      const last = bars.get(symbol)?.at(-1);
      return last && { price: last.close, date: last.date };
    },
    { confirmed: splits, waiting: waitingSplits },
  );
  const bySymbol = new Map(instruments.map((i) => [i.symbol, i]));
  const expected = await loadWaitingDividends(db, { asOf });
  const points =
    history && startedOn !== null
      ? navSeries({
          fills: ledger.fills,
          splits,
          waitingSplits,
          spinOffs,
          cashEntries: cashRows,
          bars,
          from: startedOn,
          to: date,
        })
      : undefined;
  const first = points?.at(0);
  const last = points?.at(-1);
  return {
    date,
    startedOn,
    deposit: deposit
      ? {
          date: deposit.date,
          amountUsd: deposit.amountUsd,
          gbpAmount: deposit.gbpAmount,
          gbpUsd: deposit.gbpUsd,
        }
      : null,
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
    waitingSplits,
    nav: valued.nav,
    cashWeightPct: valued.cashWeightPct,
    positions: valued.positions.map((position) => {
      const instrument = bySymbol.get(position.symbol);
      const fromSpinOff = position.lots.find((lot) => lot.spinOff)?.spinOff;
      const sellOnly = instrument?.kind === "stock" && !instrument.active;
      const notes = [
        fromSpinOff === undefined
          ? ""
          : `A spin-off of ${fromSpinOff.parent} on ${fromSpinOff.date} gave these shares. Each lot from it keeps the dates of the ${fromSpinOff.parent} lot it came from, and so the same ${String(GUARDRAILS.minHoldDays)}-day hold.`,
        sellOnly
          ? `${position.symbol} is not in the universe: the fund may sell these shares, but it cannot buy more.`
          : "",
        position.price === null
          ? `No close of ${position.symbol} is stored before ${date}, so the position counts at its cost. Ask for the prices of ${position.symbol}: that fetches the ones that are not stored.`
          : "",
      ].filter(Boolean);
      return {
        symbol: position.symbol,
        name: instrument?.name ?? null,
        sector: instrument?.sector ?? null,
        quantity: position.quantity,
        sellableQuantity: position.unlockedQuantity,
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
        ...(sellOnly ? { sellOnly: true as const } : {}),
        ...(notes.length === 0 ? {} : { note: notes.join(" ") }),
        ...(position.waitingSplits.length === 0
          ? {}
          : {
              waitingSplitNote: position.waitingSplits
                .map(
                  (split) =>
                    `A ${String(split.numerator)}-for-${String(split.denominator)} split on ${split.date} has not been applied to the holdings yet. The lots opened before ${split.date} still count the shares before it, and so do the share counts of the position; a lot opened on or after it is in the shares after it. A price dated on or after the split is in the shares after it, so then the market value counts each older lot at its shares times the ratio.`,
                )
                .join(" "),
            }),
      };
    }),
    returnPct:
      deposit === undefined || deposit.amountUsd === 0
        ? null
        : (valued.nav / deposit.amountUsd - 1) * 100,
    benchmarkReturnPct:
      first === undefined || last === undefined || first.benchmark === 0
        ? null
        : (last.benchmark / first.benchmark - 1) * 100,
    ...(points === undefined ? {} : { history: points }),
  };
}
