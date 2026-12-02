import { runTransaction } from "@tuja/server-db/run-transaction";
import { and, eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { cashEntries, journalEntries, spinOffs } from "../fund-schema.ts";
import { MARKET_TIME_ZONE } from "../guardrails.ts";
import type { ReportLanguage } from "../journal/say-in.ts";
import { checkBook } from "../ledger/check-book.ts";
import { lockBook } from "../ledger/lock-book.ts";
import { exchangeDate } from "../market/exchange-date.ts";
import { removeNoSplitOfSpinOff } from "./confirm-no-split.ts";
import { DeskError } from "./desk-error.ts";
import { noSuchSpinOff, type EditSpinOffInput } from "./edit-spin-off.ts";
import { entryKey } from "./entry-key.ts";
import { spinOffCashKey } from "./record-spin-off.ts";
import { rewriteBookLines } from "./rewrite-book-lines.ts";

/**
 * Deletes a spin-off that the owner recorded and that did not happen: its
 * shares, its cash and its journal line leave the book, the parent has all
 * its cost again, and the answer "no split" it gave to a split of the data
 * goes with it, so that split waits again. It is refused while a recorded sale needs the
 * shares.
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
      .delete(journalEntries)
      .where(
        eq(
          journalEntries.entryKey,
          entryKey.spinOff(parentSymbol, date, newSymbol),
        ),
      );
    await checkBook(tx);
    await rewriteBookLines(tx, { language, today });
  });
}
