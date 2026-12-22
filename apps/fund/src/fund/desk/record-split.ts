import { runTransaction } from "@tuja/server-db/run-transaction";
import { and, eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import {
  cashEntries,
  confirmedSplits,
  tradeLogEntries,
} from "../fund-schema.ts";
import { addDays } from "../ledger/add-days.ts";
import { checkBook } from "../ledger/check-book.ts";
import { loadLedger } from "../ledger/load-ledger.ts";
import { loadUnconfirmedSplits } from "../ledger/load-unconfirmed-splits.ts";
import { lockBook } from "../ledger/lock-book.ts";
import { splitShares } from "../ledger/replay-ledger.ts";
import type { UnconfirmedSplit } from "../ledger/unconfirmed-splits.ts";
import { sharesHeldAtOpen } from "../ledger/waiting-dividends.ts";
import { exchangeDate } from "../market/exchange-date.ts";
import { getSplits } from "../market/get-splits.ts";
import { formatUsd } from "../orders/format-price.ts";
import type { ReportLanguage } from "../trade-log/say-in.ts";
import { tradeLogText } from "../trade-log/trade-log-text.ts";
import { MARKET_TIME_ZONE } from "../trading-terms.ts";
import type { Split } from "../types.ts";
import { DeskError } from "./desk-error.ts";
import {
  deskText,
  FRACTION_CASH,
  SPLIT_ALREADY_CONFIRMED,
} from "./desk-text.ts";
import { entryKey } from "./entry-key.ts";
import { settleOrdersOf } from "./record-fill.ts";
import { rewriteBookLines } from "./rewrite-book-lines.ts";

export interface RecordSplitInput {
  symbol: string;
  /** The split's date. */
  date: string;
  /** USD the broker paid for the fractional share left over, or zero when it paid none. */
  cashUsd: number;
  /** True when the broker shows no split. The book then keeps its shares, and the split is no longer unconfirmed. */
  notAtBroker?: boolean;
  /**
   * The ratio of a split that the user enters as the broker shows it, even
   * when the market data does not show it: `numerator` new shares for
   * `denominator` old shares.
   */
  ratio?: SplitRatio;
  language?: ReportLanguage;
  now?: Date;
}

export interface SplitRatio {
  numerator: number;
  denominator: number;
}

/** True when `data` is a split with the same ratio as `ratio`. */
export function sameRatio(
  ratio: SplitRatio,
  data: SplitRatio | undefined,
): boolean {
  return (
    data !== undefined &&
    data.numerator * ratio.denominator === ratio.numerator * data.denominator
  );
}

export function splitCashKey(symbol: string, date: string): string {
  return `split_cash:${symbol}:${date}`;
}

/** Denies an amount of cash that no broker pays for a fractional share. */
export function checkSplitCash(cashUsd: number): void {
  if (
    !Number.isFinite(cashUsd) ||
    cashUsd < 0 ||
    Math.abs(cashUsd * 100 - Math.round(cashUsd * 100)) > 1e-6
  ) {
    throw new DeskError(400, FRACTION_CASH);
  }
}

/**
 * Finds the unconfirmed split that the user is answering. It denies when an
 * earlier unconfirmed split of the stock must be answered first, or when no
 * split waits on that date.
 */
export async function splitToAnswer(
  tx: FundDb,
  { symbol, date, today }: { symbol: string; date: string; today: string },
): Promise<UnconfirmedSplit> {
  const allUnconfirmed = await loadUnconfirmedSplits(tx, { asOf: today });
  const earlier = allUnconfirmed.find(
    (split) => split.symbol === symbol && split.date < date,
  );
  if (earlier) {
    throw new DeskError(
      409,
      deskText(({ say, day }) =>
        say(
          `The split of ${symbol} on ${day(earlier.date)} comes first. Confirm that one, then this one.`,
          `${symbol} 在 ${day(earlier.date)} 的拆股在前。请先确认那一次，再确认这一次。`,
        ),
      ),
    );
  }
  const unconfirmed = allUnconfirmed.find(
    (split) => split.symbol === symbol && split.date === date,
  );
  if (!unconfirmed) {
    throw new DeskError(
      404,
      deskText(({ say, day }) =>
        say(
          `The market data shows no split of ${symbol} on ${day(date)} for shares the fund held.`,
          `数据里没有基金所持 ${symbol} 在 ${day(date)} 的拆股。`,
        ),
      ),
    );
  }
  return unconfirmed;
}

/** The shares that the book held before and after a split, at the open of its date. */
export interface SplitShares {
  before: number;
  after: number;
  /** The fractional share left over. */
  fraction: number;
}

/** What the market data says about a split that the user entered. */
export interface SplitData {
  /** The market data's ratio on that date, or undefined when it shows no split then. */
  ratio: SplitRatio | undefined;
  /** The dates of the stock's other splits that the market data shows and the user has not answered. */
  otherDates: string[];
}

function splitDataNote(
  text: ReturnType<typeof tradeLogText>,
  symbol: string,
  { ratio, otherDates }: SplitData,
): string {
  if (ratio !== undefined) {
    return text.say(
      ` The market data shows ${String(ratio.numerator)} new for ${String(ratio.denominator)} old on this date.`,
      `市场数据显示这一天是每 ${String(ratio.denominator)} 股旧股换 ${String(ratio.numerator)} 股新股。`,
    );
  }
  const others = otherDates.join(", ");
  return otherDates.length === 0
    ? text.say(
        ` The market data shows no split of ${symbol} on this date.`,
        `市场数据里没有 ${symbol} 在这一天的拆股。`,
      )
    : text.say(
        ` The market data shows no split of ${symbol} on this date; it shows one on ${others}.`,
        `市场数据里没有 ${symbol} 在这一天的拆股；它显示的是 ${others} 的拆股。`,
      );
}

/**
 * Builds the text of a split answer's trade log entry and cash entry. It
 * states the user's answer and cash, the ratio and the shares that the book
 * held. When the user entered a ratio that the market data does not show, it
 * also states what the data shows (`data`).
 */
export function splitLine(
  language: ReportLanguage,
  {
    symbol,
    date,
    numerator,
    denominator,
    cashUsd,
    notAtBroker,
  }: {
    symbol: string;
    date: string;
    /** The data's ratio, or the user's for a split the user entered. */
    numerator: number;
    denominator: number;
    cashUsd: number;
    notAtBroker: boolean;
  },
  shares: SplitShares,
  data?: SplitData,
): { summary: string; rationale: string; cashNote: string } {
  const text = tradeLogText(language);
  const ratio = { numerator, denominator };
  const dataNote = data === undefined ? "" : splitDataNote(text, symbol, data);
  const cashNote = `${shares.fraction.toFixed(4)} of a share`;
  if (notAtBroker) {
    return {
      summary: text.splitNotAtBroker(symbol, date, ratio),
      rationale: text.say(
        `${String(shares.before)} shares held at the open of ${date}. From this date the position is valued at its shares times the price, with no conversion.`,
        `${date} 开盘时持有 ${String(shares.before)} 股。从这一天起，这笔持仓按股数乘以股价估值，不再折算。`,
      ),
      cashNote,
    };
  }
  const withCash = shares.fraction > 0 || cashUsd > 0;
  return {
    summary: text.splitConfirmed(symbol, date, ratio, shares, cashUsd),
    rationale:
      text.say(
        `${String(shares.before)} shares held at the open of ${date}, ${String(numerator)} new for ${String(denominator)} old, as the fund's brokerage account shows it${withCash ? `, with ${formatUsd(cashUsd)} for ${shares.fraction.toFixed(4)} of a share` : ""}.`,
        `${date} 开盘时持有 ${String(shares.before)} 股，每 ${String(denominator)} 股旧股换 ${String(numerator)} 股新股，与基金的券商账户一致${withCash ? `，${shares.fraction.toFixed(4)} 股零股折现 ${formatUsd(cashUsd)}` : ""}。`,
      ) + dataNote,
    cashNote,
  };
}

/** The shares of an unconfirmed split, as `splitLine` takes them. */
export function unconfirmedShares(split: UnconfirmedSplit): SplitShares {
  return {
    before: split.sharesBefore,
    after: split.sharesAfter,
    fraction: split.fractionalShares,
  };
}

/**
 * Stores the user's answer to an unconfirmed split: the market data's ratio,
 * or 1 for 1 when the broker shows no split, and the cash for a fractional
 * share. Returns the text of the trade log entry.
 */
export async function storeSplitAnswer(
  tx: FundDb,
  split: UnconfirmedSplit,
  {
    cashUsd,
    notAtBroker,
    language,
    now,
  }: {
    cashUsd: number;
    notAtBroker: boolean;
    language: ReportLanguage;
    now: Date;
  },
): Promise<{ summary: string; rationale: string }> {
  const line = splitLine(
    language,
    { ...split, cashUsd: notAtBroker ? 0 : cashUsd, notAtBroker },
    unconfirmedShares(split),
  );
  const inserted = await tx
    .insert(confirmedSplits)
    .values({
      symbol: split.symbol,
      date: split.date,
      numerator: notAtBroker ? 1 : split.numerator,
      denominator: notAtBroker ? 1 : split.denominator,
      cashUsd: notAtBroker ? 0 : cashUsd,
      recordedAt: now,
    })
    .onConflictDoNothing()
    .returning({ symbol: confirmedSplits.symbol });
  if (inserted.length === 0) {
    throw new DeskError(409, SPLIT_ALREADY_CONFIRMED);
  }
  if (!notAtBroker && cashUsd > 0) {
    await tx.insert(cashEntries).values({
      date: split.date,
      kind: "split_cash",
      amountUsd: cashUsd,
      symbol: split.symbol,
      dedupeKey: splitCashKey(split.symbol, split.date),
      note: line.cashNote,
    });
  }
  return line;
}

/** Answers the unconfirmed split on `date`, either at the market data's ratio or as "no split at the broker". */
async function answerUnconfirmedSplit(
  tx: FundDb,
  {
    symbol,
    date,
    cashUsd,
    notAtBroker,
    language,
    today,
    now,
  }: {
    symbol: string;
    date: string;
    cashUsd: number;
    notAtBroker: boolean;
    language: ReportLanguage;
    today: string;
    now: Date;
  },
): Promise<{
  line: { summary: string; rationale: string };
  sharesAfter: number;
}> {
  const unconfirmed = await splitToAnswer(tx, { symbol, date, today });
  const { summary, rationale } = await storeSplitAnswer(tx, unconfirmed, {
    cashUsd,
    notAtBroker,
    language,
    now,
  });
  return {
    line: { summary, rationale },
    sharesAfter: notAtBroker
      ? unconfirmed.sharesBefore
      : unconfirmed.sharesAfter,
  };
}

/** Denies a ratio that no split has. */
function checkSplitRatio({ numerator, denominator }: SplitRatio): void {
  if (
    !Number.isInteger(numerator) ||
    !Number.isInteger(denominator) ||
    numerator <= 0 ||
    denominator <= 0 ||
    numerator === denominator
  ) {
    throw new DeskError(
      400,
      deskText(({ say }) =>
        say(
          "A split ratio must be two different positive whole numbers: new shares for old shares.",
          "拆股是用整数股旧股换整数股新股，两个数不能相同。",
        ),
      ),
    );
  }
}

/** What the market data says about a split of `symbol` on `date`, and about the stock's other splits that no answer covers. */
async function splitData(
  tx: FundDb,
  { symbol, date, today }: { symbol: string; date: string; today: string },
): Promise<SplitData> {
  const answered = new Set(
    (
      await tx
        .select({ date: confirmedSplits.date })
        .from(confirmedSplits)
        .where(eq(confirmedSplits.symbol, symbol))
    ).map((answer) => answer.date),
  );
  const data = await getSplits(tx, [symbol], { before: addDays(today, 1) });
  return dataOfSplit(data, { symbol, date, answered });
}

/** What `data` says about a split of `symbol` on `date`. `answered` holds the dates of the stock's answered splits. */
export function dataOfSplit(
  data: readonly Split[],
  {
    symbol,
    date,
    answered,
  }: { symbol: string; date: string; answered: ReadonlySet<string> },
): SplitData {
  const same = data.find(
    (split) => split.symbol === symbol && split.date === date,
  );
  return {
    ratio:
      same === undefined
        ? undefined
        : { numerator: same.numerator, denominator: same.denominator },
    otherDates: data
      .filter(
        (split) =>
          split.symbol === symbol &&
          split.date !== date &&
          !answered.has(split.date),
      )
      .map((split) => split.date),
  };
}

/**
 * Stores a split that the user entered with its ratio, as the broker shows
 * it. The fund must have held the stock at the open of the split's date, the
 * date cannot be after today, and any earlier unconfirmed split of the stock
 * must be answered first. The market data may show no split or another ratio;
 * the trade log entry says so. Returns the text of the trade log entry and
 * the shares after the split.
 */
export async function storeOwnSplit(
  tx: FundDb,
  {
    symbol,
    date,
    ratio,
    cashUsd,
    language,
    today,
    now,
  }: {
    symbol: string;
    date: string;
    ratio: SplitRatio;
    cashUsd: number;
    language: ReportLanguage;
    today: string;
    now: Date;
  },
): Promise<{
  line: { summary: string; rationale: string };
  sharesAfter: number;
}> {
  checkSplitRatio(ratio);
  if (date > today) {
    throw new DeskError(
      400,
      deskText(({ say, day }) =>
        say(
          `A split's date cannot be after today, ${day(today)}.`,
          `拆股日期最晚是今天 ${day(today)}。`,
        ),
      ),
    );
  }
  const earlier = (await loadUnconfirmedSplits(tx, { asOf: today })).find(
    (split) => split.symbol === symbol && split.date < date,
  );
  if (earlier) {
    throw new DeskError(
      409,
      deskText(({ say, day }) =>
        say(
          `The split of ${symbol} on ${day(earlier.date)} comes first. Answer it in the to-do, then enter this one.`,
          `${symbol} 在 ${day(earlier.date)} 的拆股在前。请先在待办里回答它，再录入这一次。`,
        ),
      ),
    );
  }
  const before = sharesHeldAtOpen(await loadLedger(tx), symbol, date);
  if (before <= 0) {
    throw new DeskError(
      409,
      deskText(({ say, day }) =>
        say(
          `The fund held no ${symbol} at the open of ${day(date)}, so it had no shares to split.`,
          `${day(date)} 开盘时基金没有持有 ${symbol}，没有可拆的股份。`,
        ),
      ),
    );
  }
  const { whole, fraction } = splitShares(
    before,
    ratio.numerator / ratio.denominator,
  );
  const data = await splitData(tx, { symbol, date, today });
  const line = splitLine(
    language,
    { symbol, date, ...ratio, cashUsd, notAtBroker: false },
    { before, after: whole, fraction },
    sameRatio(ratio, data.ratio) ? undefined : data,
  );
  const inserted = await tx
    .insert(confirmedSplits)
    .values({ symbol, date, ...ratio, cashUsd, recordedAt: now })
    .onConflictDoNothing()
    .returning({ symbol: confirmedSplits.symbol });
  if (inserted.length === 0) {
    throw new DeskError(409, SPLIT_ALREADY_CONFIRMED);
  }
  if (cashUsd > 0) {
    await tx.insert(cashEntries).values({
      date,
      kind: "split_cash",
      amountUsd: cashUsd,
      symbol,
      dedupeKey: splitCashKey(symbol, date),
      note: line.cashNote,
    });
  }
  return {
    line: { summary: line.summary, rationale: line.rationale },
    sharesAfter: whole,
  };
}

/**
 * Confirms an unconfirmed split as the broker shows it, or enters a split
 * with the user's `ratio`. From the open of the split's date the book splits
 * the position, at the market data's ratio or the user's. The cash for a
 * fractional share enters on that date. Recording is the only way a split
 * enters the book, and each split can be recorded once.
 */
export async function recordSplit(
  db: FundDb,
  {
    symbol,
    date,
    cashUsd,
    notAtBroker = false,
    ratio,
    language = "zh",
    now = new Date(),
  }: RecordSplitInput,
): Promise<{ sharesAfter: number }> {
  checkSplitCash(cashUsd);
  return runTransaction(db, async (tx) => {
    await lockBook(tx);
    const confirmed = await tx
      .select({ symbol: confirmedSplits.symbol })
      .from(confirmedSplits)
      .where(
        and(eq(confirmedSplits.symbol, symbol), eq(confirmedSplits.date, date)),
      );
    if (confirmed.length > 0) {
      throw new DeskError(409, SPLIT_ALREADY_CONFIRMED);
    }
    const today = exchangeDate(now, MARKET_TIME_ZONE);
    const { line, sharesAfter } =
      ratio === undefined
        ? await answerUnconfirmedSplit(tx, {
            symbol,
            date,
            cashUsd,
            notAtBroker,
            language,
            today,
            now,
          })
        : await storeOwnSplit(tx, {
            symbol,
            date,
            ratio,
            cashUsd,
            language,
            today,
            now,
          });
    await tx.insert(tradeLogEntries).values({
      teamSessionId: null,
      date,
      symbol,
      kind: "split",
      orderId: null,
      entryKey: entryKey.split(symbol, date),
      ...line,
    });
    await settleOrdersOf(tx, symbol, { now });
    await checkBook(tx);
    await rewriteBookLines(tx, { language, today });
    return { sharesAfter };
  });
}
