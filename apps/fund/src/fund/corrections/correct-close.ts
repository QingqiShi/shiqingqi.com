import { runTransaction } from "@tuja/server-db/run-transaction";
import { and, eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { DeskError } from "../desk/desk-error.ts";
import { deskText } from "../desk/desk-text.ts";
import { entryKey } from "../desk/entry-key.ts";
import { closeCorrections, dailyBars, journalEntries } from "../fund-schema.ts";
import { journalText } from "../journal/journal-text.ts";
import type { ReportLanguage } from "../journal/say-in.ts";
import { storedPriceStarts } from "../market/book-symbols.ts";
import { formatPrice, formatUsd } from "../orders/format-price.ts";

export interface CorrectCloseInput {
  symbol: string;
  date: string;
  close: number;
  note: string;
  language?: ReportLanguage;
}

/**
 * The owner corrects a stored close of a stock the fund holds or held, or
 * of the benchmark: every reader of closes takes the correction instead
 * (`getCloses`). A new correction of the same close replaces the earlier
 * one. Its journal line tells the team.
 */
export async function correctClose(
  db: FundDb,
  { symbol, date, close, note, language = "zh" }: CorrectCloseInput,
): Promise<void> {
  const basis = note.trim();
  if (basis === "") {
    throw new DeskError(
      400,
      deskText(({ say }) =>
        say(
          "Say where the right close comes from.",
          "请写下正确收盘价的来源。",
        ),
      ),
    );
  }
  if (!(Number.isFinite(close) && close > 0)) {
    throw new DeskError(
      400,
      deskText(({ say }) =>
        say("A close must be above 0.", "收盘价必须大于 0。"),
      ),
    );
  }
  if (!(await storedPriceStarts(db)).has(symbol)) {
    throw new DeskError(
      400,
      deskText(({ say }) =>
        say(
          `Only a close of a stock the fund holds or held, or of the S&P 500, can be corrected, and ${symbol} is neither.`,
          `只能修正基金持有或持有过的股票、以及标普 500 的收盘价，${symbol} 都不是。`,
        ),
      ),
    );
  }
  const text = journalText(language);
  await runTransaction(db, async (tx) => {
    const cached = (
      await tx
        .select({ close: dailyBars.close })
        .from(dailyBars)
        .where(
          and(
            eq(dailyBars.symbol, symbol),
            eq(dailyBars.date, date),
            eq(dailyBars.provisional, false),
          ),
        )
    ).at(0);
    if (!cached) {
      throw new DeskError(
        404,
        deskText(({ say, day }) =>
          say(
            `No close of ${symbol} on ${day(date)} is stored: it was not a session, the session has not ended, or the fund did not need the stock yet.`,
            `没有存 ${symbol} ${day(date)} 的收盘价：那天没有交易，交易还没结束，或者那时基金还不需要这只股票。`,
          ),
        ),
      );
    }
    await tx
      .insert(closeCorrections)
      .values({ symbol, date, close, note: basis })
      .onConflictDoUpdate({
        target: [closeCorrections.symbol, closeCorrections.date],
        set: { close, note: basis, createdAt: new Date() },
      });
    const key = entryKey.closeCorrection(symbol, date);
    await tx.delete(journalEntries).where(eq(journalEntries.entryKey, key));
    await tx.insert(journalEntries).values({
      meetingId: null,
      date,
      symbol,
      kind: "correction",
      orderId: null,
      entryKey: key,
      summary: text.closeCorrection(
        symbol,
        date,
        formatUsd(cached.close),
        formatPrice(close),
      ),
      rationale: basis,
    });
  });
}
