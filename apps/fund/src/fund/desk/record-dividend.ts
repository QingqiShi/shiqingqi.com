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

/** Denies amounts or a day received that no dividend can have. */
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

/** What the data says of a dividend that the user records. */
export interface DividendData {
  /** The data's amount a share with this ex-date; undefined when the data has none. */
  perShare: number | undefined;
  /** The ex-dates of the other dividends of the stock that the data shows and the user has not recorded. */
  otherExDates: string[];
}

/** The shares of a dividend as the book reads them, and what the data says of it. */
export interface DividendBasisOf {
  /** Shares held at the open of the ex-date. */
  shares: number;
  data: DividendData;
}

/**
 * The shares the fund held at the open of a dividend's ex-date, and what
 * the data says of the dividend. Denies only when the fund held none of
 * the stock then. `leaveOut` is the key of a recorded dividend that counts
 * as not recorded: an edit reads its own dividend so.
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
          `The fund held no ${symbol} at the open of ${day(exDate)}, the ex-date, so it is owed no dividend of that day.`,
          `除息日 ${day(exDate)} 开盘时基金没有持有 ${symbol}，所以没有那天的股息。`,
        ),
      ),
    );
  }
  return { shares, data: dividendData(basis, { symbol, exDate, today }) };
}

/** What the data says of the dividend of `symbol` with `exDate`, from the book's dividend basis up to `today`. */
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
 * What a recorded dividend's trade log entry and cash entry say, from the
 * amounts the user entered and the shares the book held. When the data
 * shows no such dividend, or another amount, the line says so.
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
            ` The market data gives ${formatPrice(data.perShare ?? 0)} a share, ${formatUsd(dataGross)} before tax on these shares.`,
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
        `${String(shares)} shares held at the open of ${exDate}, ${formatPrice(perShare)} a share. Received on ${receivedOn}.`,
        `除息日 ${exDate} 开盘时持有 ${String(shares)} 股，每股 ${formatPrice(perShare)}。到账日期 ${receivedOn}。`,
      ) + dataNote,
    note: `${String(shares)} × ${formatPrice(perShare)}`,
  };
}

/**
 * Records a dividend as the user saw it at the broker, on a stock the fund
 * held at the open of its ex-date, whether or not the data shows it: the
 * net, gross less tax, enters cash on `receivedOn`. This is the only way a
 * dividend enters the book, and each one enters once.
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
