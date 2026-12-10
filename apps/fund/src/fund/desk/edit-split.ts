import { runTransaction } from "@tuja/server-db/run-transaction";
import { and, eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import {
  cashEntries,
  confirmedSplits,
  tradeLogEntries,
} from "../fund-schema.ts";
import { checkBook } from "../ledger/check-book.ts";
import { lockBook } from "../ledger/lock-book.ts";
import { exchangeDate } from "../market/exchange-date.ts";
import { MARKET_TIME_ZONE } from "../trading-terms.ts";
import { DeskError, type DeskText } from "./desk-error.ts";
import { deskText } from "./desk-text.ts";
import { entryKey } from "./entry-key.ts";
import { settleOrdersOf } from "./record-fill.ts";
import {
  checkSplitCash,
  splitCashKey,
  splitToAnswer,
  storeOwnSplit,
  storeSplitAnswer,
  type RecordSplitInput,
} from "./record-split.ts";
import { rewriteBookLines } from "./rewrite-book-lines.ts";

export function noSuchSplitAnswer(symbol: string, date: string): DeskText {
  return deskText(({ say, day }) =>
    say(
      `No answer about the split of ${symbol} on ${day(date)} is recorded.`,
      `没有录入过 ${symbol} 在 ${day(date)} 拆股的回答。`,
    ),
  );
}

/**
 * Changes the user's answer to a split, after the same checks as
 * `recordSplit`. The old answer and its cash entry are deleted. The new
 * answer is one of three: the split at the market data's ratio with cash for
 * a fractional share, "no split at the broker" (`notAtBroker`), or the
 * user's own ratio (`ratio`). The split's trade log entry is updated in
 * place.
 */
export async function editSplit(
  db: FundDb,
  {
    symbol,
    date,
    cashUsd,
    notAtBroker = false,
    ratio,
    language = "zh",
    now = new Date(),
  }: RecordSplitInput,
): Promise<void> {
  checkSplitCash(cashUsd);
  const today = exchangeDate(now, MARKET_TIME_ZONE);
  await runTransaction(db, async (tx) => {
    await lockBook(tx);
    const removed = await tx
      .delete(confirmedSplits)
      .where(
        and(eq(confirmedSplits.symbol, symbol), eq(confirmedSplits.date, date)),
      )
      .returning({ symbol: confirmedSplits.symbol });
    if (removed.length === 0) {
      throw new DeskError(404, noSuchSplitAnswer(symbol, date));
    }
    await tx
      .delete(cashEntries)
      .where(eq(cashEntries.dedupeKey, splitCashKey(symbol, date)));
    const line =
      ratio === undefined
        ? await storeSplitAnswer(
            tx,
            await splitToAnswer(tx, { symbol, date, today }),
            { cashUsd, notAtBroker, language, now },
          )
        : (
            await storeOwnSplit(tx, {
              symbol,
              date,
              ratio,
              cashUsd,
              language,
              today,
              now,
            })
          ).line;
    await tx
      .update(tradeLogEntries)
      .set({ summary: line.summary, rationale: line.rationale })
      .where(eq(tradeLogEntries.entryKey, entryKey.split(symbol, date)));
    await settleOrdersOf(tx, symbol, { now });
    await checkBook(tx);
    await rewriteBookLines(tx, { language, today });
  });
}
