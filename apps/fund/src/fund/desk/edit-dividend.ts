import { runTransaction } from "@tuja/server-db/run-transaction";
import { eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { cashEntries, journalEntries } from "../fund-schema.ts";
import { MARKET_TIME_ZONE } from "../guardrails.ts";
import { lockBook } from "../ledger/lock-book.ts";
import { roundCents } from "../ledger/round-cents.ts";
import { dividendKey } from "../ledger/waiting-dividends.ts";
import { exchangeDate } from "../market/exchange-date.ts";
import { DeskError, type DeskText } from "./desk-error.ts";
import { deskText } from "./desk-text.ts";
import { entryKey } from "./entry-key.ts";
import {
  checkDividendAmounts,
  dividendLine,
  owedDividend,
  type RecordDividendInput,
} from "./record-dividend.ts";

export function noSuchDividend(symbol: string, exDate: string): DeskText {
  return deskText(({ say, day }) =>
    say(
      `No dividend of ${symbol} with the ex-date ${day(exDate)} is recorded.`,
      `没有录入过 ${symbol} 除息日为 ${day(exDate)} 的股息。`,
    ),
  );
}

/**
 * Changes the amounts and the day received of a recorded dividend, with
 * the record's own checks. Its cash entry and its journal line are changed
 * in place.
 */
export async function editDividend(
  db: FundDb,
  {
    symbol,
    exDate,
    gross,
    tax,
    receivedOn,
    language = "zh",
    now = new Date(),
  }: RecordDividendInput,
): Promise<void> {
  const today = exchangeDate(now, MARKET_TIME_ZONE);
  checkDividendAmounts({ exDate, gross, tax, receivedOn }, today);
  const dedupeKey = dividendKey(symbol, exDate);
  await runTransaction(db, async (tx) => {
    await lockBook(tx);
    const recorded = await tx
      .select({ id: cashEntries.id })
      .from(cashEntries)
      .where(eq(cashEntries.dedupeKey, dedupeKey));
    if (recorded.length === 0) {
      throw new DeskError(404, noSuchDividend(symbol, exDate));
    }
    const waiting = await owedDividend(tx, {
      symbol,
      exDate,
      today,
      leaveOut: dedupeKey,
    });
    const line = dividendLine(
      language,
      { symbol, exDate, gross, tax, receivedOn },
      waiting,
    );
    await tx
      .update(cashEntries)
      .set({
        date: receivedOn,
        amountUsd: roundCents(gross - tax),
        taxWithheldUsd: tax,
        note: line.note,
      })
      .where(eq(cashEntries.dedupeKey, dedupeKey));
    await tx
      .update(journalEntries)
      .set({
        date: receivedOn,
        summary: line.summary,
        rationale: line.rationale,
      })
      .where(eq(journalEntries.entryKey, entryKey.dividend(symbol, exDate)));
  });
}
