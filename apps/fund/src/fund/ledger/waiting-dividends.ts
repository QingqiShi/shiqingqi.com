import { TRADING_TERMS } from "../trading-terms.ts";
import type { CashEntry, Dividend } from "../types.ts";
import {
  replayLedger,
  type LedgerFill,
  type LedgerSpinOff,
  type LedgerSplit,
} from "./replay-ledger.ts";
import { roundCents } from "./round-cents.ts";

export type NewCashEntry = Pick<
  CashEntry,
  "date" | "kind" | "amountUsd" | "symbol" | "dedupeKey" | "note"
>;

/** A dividend that the market data says the fund is owed and the user has not recorded yet. USD. */
export interface WaitingDividend {
  symbol: string;
  exDate: string;
  /** The day the company pays it. Absent while the market data does not say. */
  payDate?: string;
  /** Shares held at the open of the ex-date. */
  shares: number;
  perShare: number;
  gross: number;
  /** The US withholding tax on `gross`. */
  tax: number;
  /** What should reach cash: `gross` less `tax`. */
  net: number;
}

/** The fills, splits and spin-offs that the shares held at an open are counted from. */
export interface HoldingsInput {
  fills: readonly LedgerFill[];
  splits: readonly LedgerSplit[];
  /** The spin-offs the user recorded. */
  spinOffs: readonly LedgerSpinOff[];
}

export interface WaitingDividendsInput extends HoldingsInput {
  /** The splits in the market data, confirmed or not. The shares counted from them are only an estimate. */
  splits: readonly LedgerSplit[];
  /** Amounts as paid per share on the ex-date, with corrections applied. */
  dividends: readonly Dividend[];
  /** The `dedupeKey`s of the dividends the user has recorded. */
  recordedKeys: ReadonlySet<string>;
  /** Dividends with a later ex-date are not due yet. */
  asOf: string;
}

export function dividendKey(symbol: string, exDate: string): string {
  return `dividend:${symbol}:${exDate}`;
}

/**
 * The shares of `symbol` held at the open of `date`: the shares bought
 * before it, adjusted for splits up to it, plus the shares that spin-offs
 * up to it gave. Only the symbol and the parents that its shares came from
 * are replayed.
 */
export function sharesHeldAtOpen(
  { fills, splits, spinOffs }: HoldingsInput,
  symbol: string,
  date: string,
): number {
  const symbols = new Set([symbol]);
  const feeding = spinOffs.filter((spinOff) => spinOff.date <= date);
  let grew = true;
  while (grew) {
    grew = false;
    for (const spinOff of feeding) {
      if (
        symbols.has(spinOff.newSymbol) &&
        !symbols.has(spinOff.parentSymbol)
      ) {
        symbols.add(spinOff.parentSymbol);
        grew = true;
      }
    }
  }
  const { state } = replayLedger({
    fills: fills.filter(
      (fill) => symbols.has(fill.symbol) && fill.filledOn < date,
    ),
    splits: splits.filter((split) => symbols.has(split.symbol)),
    spinOffs: feeding.filter((spinOff) => symbols.has(spinOff.newSymbol)),
    cashEntries: [],
    asOf: date,
  });
  return (state.lots.get(symbol) ?? []).reduce(
    (sum, lot) => sum + lot.quantity,
    0,
  );
}

/** The withholding tax on a gross dividend, and the net after it. */
export function dividendAfterTax(gross: number): { tax: number; net: number } {
  const tax = roundCents(gross * TRADING_TERMS.dividendWithholdingTax);
  return { tax, net: roundCents(gross - tax) };
}

/**
 * The dividends that wait for the user to record them. A dividend waits
 * when it is in the market data, its ex-date has come, and the user has not
 * recorded it. It is paid on the shares that the fills and spin-offs say the
 * fund held at the open of the ex-date. Its gross, the US withholding tax
 * and the net are what the user is likely to see.
 */
export function waitingDividends({
  fills,
  splits,
  spinOffs,
  dividends,
  recordedKeys,
  asOf,
}: WaitingDividendsInput): WaitingDividend[] {
  const waiting: WaitingDividend[] = [];
  for (const dividend of dividends) {
    if (dividend.exDate > asOf) continue;
    if (recordedKeys.has(dividendKey(dividend.symbol, dividend.exDate))) {
      continue;
    }
    const shares = sharesHeldAtOpen(
      { fills, splits, spinOffs },
      dividend.symbol,
      dividend.exDate,
    );
    if (shares <= 0) continue;
    const gross = roundCents(shares * dividend.amount);
    if (gross === 0) continue;
    waiting.push({
      symbol: dividend.symbol,
      exDate: dividend.exDate,
      ...(dividend.payDate !== undefined && { payDate: dividend.payDate }),
      shares,
      perShare: dividend.amount,
      gross,
      ...dividendAfterTax(gross),
    });
  }
  return waiting;
}
