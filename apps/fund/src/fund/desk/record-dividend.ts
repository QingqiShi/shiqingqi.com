import { runTransaction } from "@tuja/server-db/run-transaction";
import { eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { cashEntries, journalEntries } from "../fund-schema.ts";
import { MARKET_TIME_ZONE } from "../guardrails.ts";
import { journalText } from "../journal/journal-text.ts";
import type { ReportLanguage } from "../journal/say-in.ts";
import { loadWaitingDividends } from "../ledger/load-waiting-dividends.ts";
import { lockBook } from "../ledger/lock-book.ts";
import { roundCents } from "../ledger/round-cents.ts";
import {
  dividendKey,
  type WaitingDividend,
} from "../ledger/waiting-dividends.ts";
import { exchangeDate } from "../market/exchange-date.ts";
import { formatPrice } from "../orders/format-price.ts";
import { DeskError } from "./desk-error.ts";
import { deskText } from "./desk-text.ts";
import { entryKey } from "./entry-key.ts";

export interface RecordDividendInput {
  symbol: string;
  exDate: string;
  /** USD before the withholding tax, as the broker shows it. */
  gross: number;
  /** USD of US tax the broker withheld. */
  tax: number;
  receivedOn: string;
  language?: ReportLanguage;
  now?: Date;
}

const ALREADY_RECORDED = deskText(({ say }) =>
  say("This dividend is already recorded.", "这笔股息已经录入过了。"),
);

function wholeCents(amount: number): boolean {
  return (
    Number.isFinite(amount) &&
    Math.abs(amount * 100 - Math.round(amount * 100)) < 1e-6
  );
}

/** Refuses amounts or a day received that no dividend can have. */
export function checkDividendAmounts(
  {
    exDate,
    gross,
    tax,
    receivedOn,
  }: Pick<RecordDividendInput, "exDate" | "gross" | "tax" | "receivedOn">,
  today: string,
): void {
  if (!wholeCents(gross) || gross <= 0) {
    throw new DeskError(
      400,
      deskText(({ say }) =>
        say(
          "The gross must be above zero, in whole cents.",
          "税前金额必须大于 0，精确到美分。",
        ),
      ),
    );
  }
  if (!wholeCents(tax) || tax < 0 || tax > gross) {
    throw new DeskError(
      400,
      deskText(({ say }) =>
        say(
          "The tax withheld must be zero or more, no more than the gross, in whole cents.",
          "预扣税必须不小于 0、不超过税前金额，精确到美分。",
        ),
      ),
    );
  }
  if (receivedOn < exDate || receivedOn > today) {
    throw new DeskError(
      400,
      deskText(({ say, day }) =>
        say(
          `The day it was received must be from the ex-date, ${day(exDate)}, to today, ${day(today)}.`,
          `到账日期必须在除息日 ${day(exDate)} 到今天 ${day(today)} 之间。`,
        ),
      ),
    );
  }
}

/**
 * The dividend of the data that the fund is owed, as the record of it
 * reads it. `leaveOut` is the key of a recorded dividend that counts as not
 * recorded: an edit checks its own dividend so.
 */
export async function owedDividend(
  tx: FundDb,
  {
    symbol,
    exDate,
    today,
    leaveOut,
  }: { symbol: string; exDate: string; today: string; leaveOut?: string },
): Promise<WaitingDividend> {
  const waiting = (
    await loadWaitingDividends(tx, { asOf: today, leaveOut })
  ).find((row) => row.symbol === symbol && row.exDate === exDate);
  if (!waiting) {
    throw new DeskError(
      404,
      deskText(({ say, day }) =>
        say(
          `The data shows no dividend of ${symbol} with the ex-date ${day(exDate)} on shares the fund held.`,
          `数据里没有基金所持 ${symbol} 在除息日 ${day(exDate)} 的股息。`,
        ),
      ),
    );
  }
  return waiting;
}

/** What a recorded dividend's journal line and cash entry say, from the amounts the owner entered and the shares the book held. */
export function dividendLine(
  language: ReportLanguage,
  {
    symbol,
    exDate,
    gross,
    tax,
    receivedOn,
  }: Pick<
    RecordDividendInput,
    "symbol" | "exDate" | "gross" | "tax" | "receivedOn"
  >,
  { shares, perShare }: Pick<WaitingDividend, "shares" | "perShare">,
): { summary: string; rationale: string; note: string } {
  const text = journalText(language);
  return {
    summary: text.dividend(symbol, exDate, {
      gross,
      tax,
      net: roundCents(gross - tax),
    }),
    rationale: text.say(
      `${String(shares)} shares held at the open of ${exDate}, ${formatPrice(perShare)} a share. Received on ${receivedOn}.`,
      `除息日 ${exDate} 开盘时持有 ${String(shares)} 股，每股 ${formatPrice(perShare)}。到账日期 ${receivedOn}。`,
    ),
    note: `${String(shares)} × ${formatPrice(perShare)}`,
  };
}

/**
 * Records a dividend that the data says the fund is owed, as the owner saw
 * it at the broker: the net, gross less tax, enters cash on `receivedOn`.
 * This is the only way a dividend enters the book, and each one enters once.
 */
export async function recordDividend(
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
): Promise<{ cashEntryId: string }> {
  const today = exchangeDate(now, MARKET_TIME_ZONE);
  checkDividendAmounts({ exDate, gross, tax, receivedOn }, today);
  const dedupeKey = dividendKey(symbol, exDate);
  return runTransaction(db, async (tx) => {
    await lockBook(tx);
    const recorded = await tx
      .select({ id: cashEntries.id })
      .from(cashEntries)
      .where(eq(cashEntries.dedupeKey, dedupeKey));
    if (recorded.length > 0) {
      throw new DeskError(409, ALREADY_RECORDED);
    }
    const waiting = await owedDividend(tx, { symbol, exDate, today });
    const line = dividendLine(
      language,
      { symbol, exDate, gross, tax, receivedOn },
      waiting,
    );
    const inserted = await tx
      .insert(cashEntries)
      .values({
        date: receivedOn,
        kind: "dividend",
        amountUsd: roundCents(gross - tax),
        symbol,
        dedupeKey,
        exDate,
        taxWithheldUsd: tax,
        note: line.note,
      })
      .onConflictDoNothing({ target: cashEntries.dedupeKey })
      .returning({ id: cashEntries.id });
    const entry = inserted.at(0);
    if (!entry) throw new DeskError(409, ALREADY_RECORDED);
    await tx.insert(journalEntries).values({
      meetingId: null,
      date: receivedOn,
      symbol,
      kind: "dividend",
      orderId: null,
      entryKey: entryKey.dividend(symbol, exDate),
      summary: line.summary,
      rationale: line.rationale,
    });
    return { cashEntryId: entry.id };
  });
}
