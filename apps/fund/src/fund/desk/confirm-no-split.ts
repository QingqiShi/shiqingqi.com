import type { FundDb } from "#src/db/types.ts";
import { journalEntries } from "../fund-schema.ts";
import type { ReportLanguage } from "../journal/say-in.ts";
import type { WaitingSplit } from "../ledger/waiting-splits.ts";
import { entryKey } from "./entry-key.ts";
import { storeSplitAnswer } from "./record-split.ts";

/**
 * Stores the owner's answer that the broker shows no split for a split of
 * the data: a confirmed ratio of 1 for 1, so that the book keeps its
 * shares and values them with no conversion from this date. The data's
 * ratio is then not a split of the shares, for example the price change
 * of a spin-off. Call it inside the caller's transaction.
 */
export async function confirmNoSplit(
  tx: FundDb,
  {
    split,
    language,
    now,
  }: { split: WaitingSplit; language: ReportLanguage; now: Date },
): Promise<void> {
  const line = await storeSplitAnswer(tx, split, {
    cashUsd: 0,
    notAtBroker: true,
    language,
    now,
  });
  await tx.insert(journalEntries).values({
    meetingId: null,
    date: split.date,
    symbol: split.symbol,
    kind: "split",
    orderId: null,
    entryKey: entryKey.split(split.symbol, split.date),
    ...line,
  });
}
