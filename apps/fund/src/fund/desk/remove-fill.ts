import { runTransaction } from "@tuja/server-db/run-transaction";
import { eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { fills, tradeLogEntries } from "../fund-schema.ts";
import { checkBook } from "../ledger/check-book.ts";
import { lockBook } from "../ledger/lock-book.ts";
import { exchangeDate } from "../market/exchange-date.ts";
import type { ReportLanguage } from "../trade-log/say-in.ts";
import { MARKET_TIME_ZONE } from "../trading-terms.ts";
import { fillForUpdate } from "./edit-fill.ts";
import { entryKey } from "./entry-key.ts";
import { settleOrder } from "./record-fill.ts";
import { rewriteBookLines } from "./rewrite-book-lines.ts";

/**
 * Removes a recorded fill from the book. It deletes the fill and its trade
 * log entry and writes nothing in their place. The order's status is then set
 * again from its remaining fills (`settleOrder`).
 */
export async function removeFill(
  db: FundDb,
  {
    fillId,
    language = "zh",
    now = new Date(),
  }: { fillId: string; language?: ReportLanguage; now?: Date },
): Promise<void> {
  const today = exchangeDate(now, MARKET_TIME_ZONE);
  await runTransaction(db, async (tx) => {
    await lockBook(tx);
    const { fill, order } = await fillForUpdate(tx, fillId);
    await tx
      .delete(tradeLogEntries)
      .where(eq(tradeLogEntries.entryKey, entryKey.fill(fill.id)));
    await tx.delete(fills).where(eq(fills.id, fill.id));
    await settleOrder(tx, order, { now });
    await checkBook(tx);
    await rewriteBookLines(tx, { language, today });
  });
}
