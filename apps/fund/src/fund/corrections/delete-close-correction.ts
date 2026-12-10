import { runTransaction } from "@tuja/server-db/run-transaction";
import { eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { DeskError } from "../desk/desk-error.ts";
import { deskText } from "../desk/desk-text.ts";
import { entryKey } from "../desk/entry-key.ts";
import { closeCorrections, tradeLogEntries } from "../fund-schema.ts";

/**
 * The user deletes a correction of a close, once the source has the right
 * one: readers take the cached close again, and its trade log entry goes, as
 * the line of any entry the user takes back.
 */
export async function deleteCloseCorrection(
  db: FundDb,
  id: string,
): Promise<void> {
  await runTransaction(db, async (tx) => {
    const removed = await tx
      .delete(closeCorrections)
      .where(eq(closeCorrections.id, id))
      .returning();
    const row = removed.at(0);
    if (!row) {
      throw new DeskError(
        404,
        deskText(({ say }) =>
          say("There is no such correction.", "没有这条修正。"),
        ),
      );
    }
    await tx
      .delete(tradeLogEntries)
      .where(
        eq(
          tradeLogEntries.entryKey,
          entryKey.closeCorrection(row.symbol, row.date),
        ),
      );
  });
}
