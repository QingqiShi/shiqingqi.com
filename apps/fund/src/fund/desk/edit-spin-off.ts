import { runTransaction } from "@tuja/server-db/run-transaction";
import { and, eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { cashEntries, tradeLogEntries, spinOffs } from "../fund-schema.ts";
import { checkBook } from "../ledger/check-book.ts";
import { lockBook } from "../ledger/lock-book.ts";
import { exchangeDate } from "../market/exchange-date.ts";
import { MARKET_TIME_ZONE } from "../trading-terms.ts";
import { removeNoSplitOfSpinOff } from "./confirm-no-split.ts";
import { DeskError, type DeskText } from "./desk-error.ts";
import { deskText } from "./desk-text.ts";
import { entryKey } from "./entry-key.ts";
import {
  checkSpinOffValues,
  prepareSpinOff,
  spinOffCashKey,
  storeSpinOff,
  type RecordedSpinOff,
  type RecordSpinOffInput,
} from "./record-spin-off.ts";
import { rewriteBookLines } from "./rewrite-book-lines.ts";

export interface EditSpinOffInput extends RecordSpinOffInput {
  /** The recorded spin-off that the new values replace. */
  was: { parentSymbol: string; date: string; newSymbol: string };
}

export function noSuchSpinOff(was: EditSpinOffInput["was"]): DeskText {
  return deskText(({ say, day }) =>
    say(
      `No spin-off of ${was.newSymbol} from ${was.parentSymbol} on ${day(was.date)} is recorded.`,
      `没有录入过 ${was.parentSymbol} 在 ${day(was.date)} 分拆出 ${was.newSymbol} 的记录。`,
    ),
  );
}

/**
 * Replaces a recorded spin-off with new values, which may include a new
 * parent. In one transaction it deletes the old spin-off with its cash and
 * its "no split" answer, then stores the new spin-off with the same checks
 * and cost calculation as `recordSpinOff`. The spin-off's trade log entry is
 * updated in place to state the new values.
 */
export async function editSpinOff(
  db: FundDb,
  input: EditSpinOffInput,
): Promise<RecordedSpinOff> {
  const {
    parentSymbol,
    was,
    date,
    newSymbol,
    provider,
    language = "zh",
    now = new Date(),
  } = input;
  const today = exchangeDate(now, MARKET_TIME_ZONE);
  checkSpinOffValues(input, today);
  const oldKey = entryKey.spinOff(was.parentSymbol, was.date, was.newSymbol);
  await prepareSpinOff(db, {
    parentSymbol,
    date,
    newSymbol,
    provider,
    now,
  });
  return runTransaction(db, async (tx) => {
    await lockBook(tx);
    const removed = await tx
      .delete(spinOffs)
      .where(
        and(
          eq(spinOffs.parentSymbol, was.parentSymbol),
          eq(spinOffs.date, was.date),
          eq(spinOffs.newSymbol, was.newSymbol),
        ),
      )
      .returning({ recordedAt: spinOffs.recordedAt });
    if (removed.length === 0) {
      throw new DeskError(404, noSuchSpinOff(was));
    }
    await tx
      .delete(cashEntries)
      .where(
        eq(
          cashEntries.dedupeKey,
          spinOffCashKey(was.parentSymbol, was.date, was.newSymbol),
        ),
      );
    await removeNoSplitOfSpinOff(tx, {
      parentSymbol: was.parentSymbol,
      date: was.date,
      recordedAt: removed[0].recordedAt,
    });
    const { line, ...recorded } = await storeSpinOff(tx, input, {
      today,
      language,
      now,
    });
    await tx
      .update(tradeLogEntries)
      .set({
        date,
        symbol: newSymbol,
        entryKey: entryKey.spinOff(parentSymbol, date, newSymbol),
        ...line,
      })
      .where(eq(tradeLogEntries.entryKey, oldKey));
    await checkBook(tx);
    await rewriteBookLines(tx, { language, today });
    return recorded;
  });
}
