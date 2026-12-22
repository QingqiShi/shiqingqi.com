import { runTransaction } from "@tuja/server-db/run-transaction";
import { and, eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { cashEntries, tradeLogEntries, spinOffs } from "../fund-schema.ts";
import { checkBook } from "../ledger/check-book.ts";
import { lockBook } from "../ledger/lock-book.ts";
import { exchangeDate } from "../market/exchange-date.ts";
import type { ReportLanguage } from "../trade-log/say-in.ts";
import { MARKET_TIME_ZONE } from "../trading-terms.ts";
import { removeNoSplitOfSpinOff } from "./confirm-no-split.ts";
import { DeskError } from "./desk-error.ts";
import { noSuchSpinOff, type EditSpinOffInput } from "./edit-spin-off.ts";
import { entryKey } from "./entry-key.ts";
import { spinOffCashKey } from "./record-spin-off.ts";
import { rewriteBookLines } from "./rewrite-book-lines.ts";

/**
 * Deletes a spin-off that the user recorded but that did not happen. The
 * spin-off's shares, cash and trade log entry leave the book, and the parent
 * has all its cost again. The "no split" answer that the spin-off gave to the
 * market data's split of the parent is deleted too, so that split waits on
 * the home page again. It throws a denial when a recorded sale needs the
 * spin-off's shares.
 */
export async function removeSpinOff(
  db: FundDb,
  {
    parentSymbol,
    date,
    newSymbol,
    language = "zh",
    now = new Date(),
  }: EditSpinOffInput["was"] & { language?: ReportLanguage; now?: Date },
): Promise<void> {
  const today = exchangeDate(now, MARKET_TIME_ZONE);
  await runTransaction(db, async (tx) => {
    await lockBook(tx);
    const removed = await tx
      .delete(spinOffs)
      .where(
        and(
          eq(spinOffs.parentSymbol, parentSymbol),
          eq(spinOffs.date, date),
          eq(spinOffs.newSymbol, newSymbol),
        ),
      )
      .returning({ recordedAt: spinOffs.recordedAt });
    if (removed.length === 0) {
      throw new DeskError(
        404,
        noSuchSpinOff({ parentSymbol, date, newSymbol }),
      );
    }
    await tx
      .delete(cashEntries)
      .where(
        eq(
          cashEntries.dedupeKey,
          spinOffCashKey(parentSymbol, date, newSymbol),
        ),
      );
    await removeNoSplitOfSpinOff(tx, {
      parentSymbol,
      date,
      recordedAt: removed[0].recordedAt,
    });
    await tx
      .delete(tradeLogEntries)
      .where(
        eq(
          tradeLogEntries.entryKey,
          entryKey.spinOff(parentSymbol, date, newSymbol),
        ),
      );
    await checkBook(tx);
    await rewriteBookLines(tx, { language, today });
  });
}
