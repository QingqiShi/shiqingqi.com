import { runTransaction } from "@tuja/server-db/run-transaction";
import { eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { cashEntries, tradeLogEntries } from "../fund-schema.ts";
import {
  loadDividendBasis,
  type DividendBasis,
} from "../ledger/load-waiting-dividends.ts";
import { lockBook } from "../ledger/lock-book.ts";
import { roundCents } from "../ledger/round-cents.ts";
import {
  dividendKey,
  sharesHeldAtOpen,
  waitingDividends,
} from "../ledger/waiting-dividends.ts";
import { exchangeDate } from "../market/exchange-date.ts";
import { formatPrice, formatUsd } from "../orders/format-price.ts";
import type { ReportLanguage } from "../trade-log/say-in.ts";
import { tradeLogText } from "../trade-log/trade-log-text.ts";
import { MARKET_TIME_ZONE } from "../trading-terms.ts";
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

/** Denies amounts or a received date that no dividend can have. */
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
          "The gross amount must be more than zero, and a whole number of cents.",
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
          "The tax withheld must be zero or more, no more than the gross amount, and a whole number of cents.",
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
          `The received date must be on or after the ex-date, ${day(exDate)}, and no later than today, ${day(today)}.`,
          `到账日期必须在除息日 ${day(exDate)} 到今天 ${day(today)} 之间。`,
        ),
      ),
    );
  }
}

/** What the market data says about the dividend that the user is recording. */
export interface DividendData {
  /** The market data's amount per share for this ex-date, or undefined when the data has no dividend for it. */
  perShare: number | undefined;
  /** The ex-dates of the stock's other dividends that the market data shows and the user has not recorded. */
  otherExDates: string[];
}

/** The shares that the book held for a dividend, and what the market data says about it. */
export interface DividendBasisOf {
  /** Shares held at the open of the ex-date. */
  shares: number;
  data: DividendData;
}

/**
 * Returns the shares the fund held at the open of a dividend's ex-date, and
 * what the market data says about the dividend. It denies only when the fund
 * held none of the stock then. `leaveOut` is the key of a recorded dividend
 * to treat as not recorded; an edit passes the key of the dividend that it
 * edits.
 */
export async function dividendBasisOf(
  tx: FundDb,
  {
    symbol,
    exDate,
    today,
    leaveOut,
  }: { symbol: string; exDate: string; today: string; leaveOut?: string },
): Promise<DividendBasisOf> {
  const basis = await loadDividendBasis(tx, { asOf: today });
  if (leaveOut !== undefined) basis.recordedKeys.delete(leaveOut);
  const shares = sharesHeldAtOpen(basis.holdings, symbol, exDate);
  if (shares <= 0) {
    throw new DeskError(
      409,
      deskText(({ say, day }) =>
        say(
          `The fund held no ${symbol} at the open of ${day(exDate)}, the ex-date, so no dividend is owed for that day.`,
          `除息日 ${day(exDate)} 开盘时基金没有持有 ${symbol}，所以没有那天的股息。`,
        ),
      ),
    );
  }
  return { shares, data: dividendData(basis, { symbol, exDate, today }) };
}

/** What the market data says about the dividend of `symbol` with the ex-date `exDate`, read from the dividend basis as of `today`. */
export function dividendData(
  { holdings, dividends, recordedKeys }: DividendBasis,
  { symbol, exDate, today }: { symbol: string; exDate: string; today: string },
): DividendData {
  return {
    perShare: dividends.find(
      (dividend) => dividend.symbol === symbol && dividend.exDate === exDate,
    )?.amount,
    otherExDates: waitingDividends({
      ...holdings,
      dividends: dividends.filter(
        (dividend) => dividend.symbol === symbol && dividend.exDate !== exDate,
      ),
      recordedKeys,
      asOf: today,
    }).map((dividend) => dividend.exDate),
  };
}

/**
 * Builds the text of a recorded dividend's trade log entry and cash entry,
 * from the amounts the user entered and the shares the book held. The text
 * says so when the market data shows no such dividend or shows another
 * amount.
 */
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
  { shares, data }: DividendBasisOf,
): { summary: string; rationale: string; note: string } {
  const text = tradeLogText(language);
  const dataGross =
    data.perShare === undefined
      ? undefined
      : roundCents(shares * data.perShare);
  const perShare =
    data.perShare !== undefined && dataGross === gross
      ? data.perShare
      : gross / shares;
  const others = data.otherExDates.join(", ");
  const dataNote =
    dataGross === undefined
      ? data.otherExDates.length === 0
        ? text.say(
            ` The market data shows no dividend of ${symbol} with this ex-date.`,
            `市场数据里没有 ${symbol} 在这个除息日的股息。`,
          )
        : text.say(
            ` The market data shows no dividend of ${symbol} with this ex-date; it shows one with the ex-date ${others}.`,
            `市场数据里没有 ${symbol} 在这个除息日的股息；它显示的是除息日为 ${others} 的股息。`,
          )
      : dataGross === gross
        ? ""
        : text.say(
            ` The market data gives ${formatPrice(data.perShare ?? 0)} per share, ${formatUsd(dataGross)} before tax on these shares.`,
            `市场数据给出的是每股 ${formatPrice(data.perShare ?? 0)}，这些股份税前合计 ${formatUsd(dataGross)}。`,
          );
  return {
    summary: text.dividend(symbol, exDate, {
      gross,
      tax,
      net: roundCents(gross - tax),
    }),
    rationale:
      text.say(
        `${String(shares)} shares held at the open of ${exDate}, ${formatPrice(perShare)} per share. Received on ${receivedOn}.`,
        `除息日 ${exDate} 开盘时持有 ${String(shares)} 股，每股 ${formatPrice(perShare)}。到账日期 ${receivedOn}。`,
      ) + dataNote,
    note: `${String(shares)} × ${formatPrice(perShare)}`,
  };
}

/**
 * Records a dividend as the user saw it at the broker. The fund must have
 * held the stock at the open of the ex-date. The market data does not need to
 * show the dividend. The net amount (gross minus tax) enters cash on
 * `receivedOn`. Recording is the only way a dividend enters the book, and
 * each dividend can be recorded once.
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
    const line = dividendLine(
      language,
      { symbol, exDate, gross, tax, receivedOn },
      await dividendBasisOf(tx, { symbol, exDate, today }),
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
    await tx.insert(tradeLogEntries).values({
      teamSessionId: null,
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
