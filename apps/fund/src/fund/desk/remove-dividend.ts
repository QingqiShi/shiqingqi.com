import { runTransaction } from "@tuja/server-db/run-transaction";
import { eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { cashEntries, tradeLogEntries } from "../fund-schema.ts";
import { lockBook } from "../ledger/lock-book.ts";
import { dividendKey } from "../ledger/waiting-dividends.ts";
import { DeskError } from "./desk-error.ts";
import { noSuchDividend } from "./edit-dividend.ts";
import { entryKey } from "./entry-key.ts";

/**
 * Removes a recorded dividend, so that the user's answer becomes "not
 * received". It deletes the dividend's cash entry and trade log entry. The
 * dividend then waits on the home page again, for as long as the market data says
 * the fund is owed it.
 */
export async function removeDividend(
  db: FundDb,
  { symbol, exDate }: { symbol: string; exDate: string },
): Promise<void> {
  await runTransaction(db, async (tx) => {
    await lockBook(tx);
    const removed = await tx
      .delete(cashEntries)
      .where(eq(cashEntries.dedupeKey, dividendKey(symbol, exDate)))
      .returning({ id: cashEntries.id });
    if (removed.length === 0) {
      throw new DeskError(404, noSuchDividend(symbol, exDate));
    }
    await tx
      .delete(tradeLogEntries)
      .where(eq(tradeLogEntries.entryKey, entryKey.dividend(symbol, exDate)));
  });
}
