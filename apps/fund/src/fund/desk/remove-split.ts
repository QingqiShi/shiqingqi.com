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
import type { ReportLanguage } from "../trade-log/say-in.ts";
import { MARKET_TIME_ZONE } from "../trading-terms.ts";
import { DeskError } from "./desk-error.ts";
import { noSuchSplitAnswer } from "./edit-split.ts";
import { entryKey } from "./entry-key.ts";
import { settleOrdersOf } from "./record-fill.ts";
import { splitCashKey } from "./record-split.ts";
import { rewriteBookLines } from "./rewrite-book-lines.ts";

/**
 * Takes the user's answer about a split out of the book, with its cash
 * and its trade log entry: the shares are as before it, and a split of the
 * data on that date waits on the Desk again.
 */
export async function removeSplit(
  db: FundDb,
  {
    symbol,
    date,
    language = "zh",
    now = new Date(),
  }: { symbol: string; date: string; language?: ReportLanguage; now?: Date },
): Promise<void> {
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
    await tx
      .delete(tradeLogEntries)
      .where(eq(tradeLogEntries.entryKey, entryKey.split(symbol, date)));
    await settleOrdersOf(tx, symbol, { now });
    await checkBook(tx);
    await rewriteBookLines(tx, { language, today });
  });
}
