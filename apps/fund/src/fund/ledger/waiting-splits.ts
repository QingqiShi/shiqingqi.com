import type { Split } from "../types.ts";
import {
  splitShares,
  type LedgerFill,
  type LedgerSpinOff,
  type LedgerSplit,
} from "./replay-ledger.ts";
import { roundCents } from "./round-cents.ts";
import { sharesHeldAtOpen } from "./waiting-dividends.ts";

/** A split of the data on shares the fund held, which the book does not have until the owner confirms it. */
export interface WaitingSplit extends LedgerSplit {
  /** Shares held at the open of the split's date, in the book. */
  sharesBefore: number;
  /** The whole shares the split makes of them. */
  sharesAfter: number;
  /** The part of a share left over, which the broker pays in cash. */
  fractionalShares: number;
  /** USD: the fraction at the close of the split's date as traded; null when that close is not stored yet. */
  cashUsd: number | null;
  /** True when a seat's correction gave or changed the ratio. */
  corrected: boolean;
}

export interface WaitingSplitsInput {
  fills: readonly LedgerFill[];
  /** The splits the owner confirmed: the book replays only these. */
  confirmedSplits: readonly LedgerSplit[];
  /** The spin-offs the owner recorded. */
  spinOffs: readonly LedgerSpinOff[];
  /** The splits of the data, with corrections applied. */
  dataSplits: readonly (Split & { corrections?: readonly unknown[] })[];
  /** The close on the split's date as traded then; undefined when no bar of that date is stored. */
  closeOn: (symbol: string, date: string) => number | undefined;
  /** Splits with a later date have not come yet. */
  asOf: string;
}

/**
 * The splits that wait for the owner's confirmation: each split of the data
 * whose date has come, of a symbol the book held at the open of that date,
 * that the owner has not confirmed. Its share counts and cash are what the
 * owner is likely to see at the broker.
 */
export function waitingSplits({
  fills,
  confirmedSplits,
  spinOffs,
  dataSplits,
  closeOn,
  asOf,
}: WaitingSplitsInput): WaitingSplit[] {
  const confirmed = new Set(
    confirmedSplits.map((split) => `${split.symbol}:${split.date}`),
  );
  const waiting: WaitingSplit[] = [];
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
    waiting.push({
      symbol: split.symbol,
      date: split.date,
      numerator: split.numerator,
      denominator: split.denominator,
      sharesBefore,
      sharesAfter: whole,
      fractionalShares: fraction,
      cashUsd: close === undefined ? null : roundCents(fraction * close),
      corrected: (split.corrections?.length ?? 0) > 0,
    });
  }
  return waiting;
}
