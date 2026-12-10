import { runTransaction } from "@tuja/server-db/run-transaction";
import { and, eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { DeskError } from "../desk/desk-error.ts";
import { deskText } from "../desk/desk-text.ts";
import { entryKey } from "../desk/entry-key.ts";
import {
  closeCorrections,
  dailyBars,
  tradeLogEntries,
} from "../fund-schema.ts";
import { storedPriceStarts } from "../market/book-symbols.ts";
import { formatPrice, formatUsd } from "../orders/format-price.ts";
import type { ReportLanguage } from "../trade-log/say-in.ts";
import { tradeLogText } from "../trade-log/trade-log-text.ts";

export interface CorrectCloseInput {
  symbol: string;
  date: string;
  close: number;
  note: string;
  language?: ReportLanguage;
}

/**
 * Records the user's correction of a stored close of a stock that the fund
 * holds or has held, or of the benchmark. Every reader of closes then gets
 * the correction instead (`getCloses`). A new correction of the same close
 * replaces the earlier one. A trade log entry tells the team.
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
          `Only the close of a stock that the fund holds or has held, or of the S&P 500, can be corrected, and ${symbol} is neither.`,
          `只能修正基金持有或持有过的股票、以及标普 500 的收盘价，${symbol} 都不是。`,
        ),
      ),
    );
  }
  const text = tradeLogText(language);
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
            `No close of ${symbol} on ${day(date)} is stored: it was not a trading day, the trading day has not ended, or the fund did not need the stock yet.`,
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
    await tx.delete(tradeLogEntries).where(eq(tradeLogEntries.entryKey, key));
    await tx.insert(tradeLogEntries).values({
      teamSessionId: null,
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
