import { and, eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { confirmedSplits, tradeLogEntries } from "../fund-schema.ts";
import type { UnconfirmedSplit } from "../ledger/unconfirmed-splits.ts";
import type { ReportLanguage } from "../trade-log/say-in.ts";
import { entryKey } from "./entry-key.ts";
import { storeSplitAnswer } from "./record-split.ts";

/**
 * Stores the user's answer that the broker shows no split on a date where
 * the market data shows one. The answer is stored as a confirmed 1-for-1
 * split, so from that date the book keeps its shares and values them with no
 * conversion. This happens when the market data reads something else as a
 * split, such as the price drop of a spin-off. Call it inside the caller's
 * transaction.
 */
export async function confirmNoSplit(
  tx: FundDb,
  {
    split,
    language,
    now,
  }: { split: UnconfirmedSplit; language: ReportLanguage; now: Date },
): Promise<void> {
  const line = await storeSplitAnswer(tx, split, {
    cashUsd: 0,
    notAtBroker: true,
    language,
    now,
  });
  await tx.insert(tradeLogEntries).values({
    teamSessionId: null,
    date: split.date,
    symbol: split.symbol,
    kind: "split",
    orderId: null,
    entryKey: entryKey.split(split.symbol, split.date),
    ...line,
  });
}

/**
 * Deletes the "no split" answer that a spin-off gave to the market data's
 * split of the parent on the spin-off's date, and the answer's trade log
 * entry. Only the answer that was stored together with the spin-off (the
 * same `recordedAt`) is deleted. Call it inside the caller's transaction
 * when the spin-off leaves the book.
 */
export async function removeNoSplitOfSpinOff(
  tx: FundDb,
  {
    parentSymbol,
    date,
    recordedAt,
  }: { parentSymbol: string; date: string; recordedAt: Date },
): Promise<void> {
  const removed = await tx
    .delete(confirmedSplits)
    .where(
      and(
        eq(confirmedSplits.symbol, parentSymbol),
        eq(confirmedSplits.date, date),
        eq(confirmedSplits.numerator, confirmedSplits.denominator),
        eq(confirmedSplits.recordedAt, recordedAt),
      ),
    )
    .returning({ symbol: confirmedSplits.symbol });
  if (removed.length === 0) return;
  await tx
    .delete(tradeLogEntries)
    .where(eq(tradeLogEntries.entryKey, entryKey.split(parentSymbol, date)));
}
