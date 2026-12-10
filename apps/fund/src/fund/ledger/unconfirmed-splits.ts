import type { Split } from "../types.ts";
import {
  splitShares,
  type LedgerFill,
  type LedgerSpinOff,
  type LedgerSplit,
} from "./replay-ledger.ts";
import { roundCents } from "./round-cents.ts";
import { sharesHeldAtOpen } from "./waiting-dividends.ts";

/** A split in the market data on shares the fund held. The book does not have it until the user confirms it. */
export interface UnconfirmedSplit extends LedgerSplit {
  /** Shares held at the open of the split's date, in the book. */
  sharesBefore: number;
  /** The whole shares the split makes of them. */
  sharesAfter: number;
  /** The fractional share left over, which the broker pays in cash. */
  fractionalShares: number;
  /** USD: the value of the fraction at the close on the split's date, as traded then; null when that close is not stored yet. */
  cashUsd: number | null;
}

export interface UnconfirmedSplitsInput {
  fills: readonly LedgerFill[];
  /** The splits the user confirmed: the book replays only these. */
  confirmedSplits: readonly LedgerSplit[];
  /** The spin-offs the user recorded. */
  spinOffs: readonly LedgerSpinOff[];
  /** The splits in the market data. */
  dataSplits: readonly Split[];
  /** The close on the split's date as traded then; undefined when no bar of that date is stored. */
  closeOn: (symbol: string, date: string) => number | undefined;
  /** Splits dated after this day have not happened yet. */
  asOf: string;
}

/**
 * The splits that the user has not confirmed yet. These are the splits in
 * the market data that are dated up to `asOf`, of a symbol that the book
 * held at the open of the split's date. The share counts and cash are what
 * the user is likely to see at the broker.
 */
export function unconfirmedSplits({
  fills,
  confirmedSplits,
  spinOffs,
  dataSplits,
  closeOn,
  asOf,
}: UnconfirmedSplitsInput): UnconfirmedSplit[] {
  const confirmed = new Set(
    confirmedSplits.map((split) => `${split.symbol}:${split.date}`),
  );
  const unconfirmed: UnconfirmedSplit[] = [];
  for (const split of dataSplits) {
    if (split.date > asOf || confirmed.has(`${split.symbol}:${split.date}`)) {
      continue;
    }
    const sharesBefore = sharesHeldAtOpen(
      { fills, splits: confirmedSplits, spinOffs },
      split.symbol,
      split.date,
    );
    if (sharesBefore <= 0) continue;
    const { whole, fraction } = splitShares(
      sharesBefore,
      split.numerator / split.denominator,
    );
    const close = fraction === 0 ? 0 : closeOn(split.symbol, split.date);
    unconfirmed.push({
      symbol: split.symbol,
      date: split.date,
      numerator: split.numerator,
      denominator: split.denominator,
      sharesBefore,
      sharesAfter: whole,
      fractionalShares: fraction,
      cashUsd: close === undefined ? null : roundCents(fraction * close),
    });
  }
  return unconfirmed;
}
