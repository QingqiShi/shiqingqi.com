import { runTransaction } from "@tuja/server-db/run-transaction";
import { and, eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import {
  cashEntries,
  confirmedSplits,
  journalEntries,
} from "../fund-schema.ts";
import { MARKET_TIME_ZONE } from "../guardrails.ts";
import { journalText } from "../journal/journal-text.ts";
import type { ReportLanguage } from "../journal/say-in.ts";
import { checkBook } from "../ledger/check-book.ts";
import { loadWaitingSplits } from "../ledger/load-waiting-splits.ts";
import { lockBook } from "../ledger/lock-book.ts";
import type { WaitingSplit } from "../ledger/waiting-splits.ts";
import { exchangeDate } from "../market/exchange-date.ts";
import { formatUsd } from "../orders/format-price.ts";
import { DeskError } from "./desk-error.ts";
import {
  deskText,
  FRACTION_CASH,
  SPLIT_ALREADY_CONFIRMED,
} from "./desk-text.ts";
import { entryKey } from "./entry-key.ts";
import { rewriteBookLines } from "./rewrite-book-lines.ts";

export interface RecordSplitInput {
  symbol: string;
  /** The split's date. */
  date: string;
  /** USD the broker paid for the part of a share left over; zero when none. */
  cashUsd: number;
  /** True when the broker shows no split: the book keeps its shares, and the split stops waiting. */
  notAtBroker?: boolean;
  language?: ReportLanguage;
  now?: Date;
}

export function splitCashKey(symbol: string, date: string): string {
  return `split_cash:${symbol}:${date}`;
}

/** Refuses cash for a part of a share that no broker pays. */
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
 * The split of the data that the owner answers, as the answer reads it: it
 * must wait, and an earlier split of the stock that waits comes first.
 */
export async function splitToAnswer(
  tx: FundDb,
  { symbol, date, today }: { symbol: string; date: string; today: string },
): Promise<WaitingSplit> {
  const allWaiting = await loadWaitingSplits(tx, { asOf: today });
  const earlier = allWaiting.find(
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
  const waiting = allWaiting.find(
    (split) => split.symbol === symbol && split.date === date,
  );
  if (!waiting) {
    throw new DeskError(
      404,
      deskText(({ say, day }) =>
        say(
          `The data shows no split of ${symbol} on ${day(date)} on shares the fund held.`,
          `数据里没有基金所持 ${symbol} 在 ${day(date)} 的拆股。`,
        ),
      ),
    );
  }
  return waiting;
}

/** What the book did with a split at the open of its date. */
export interface SplitShares {
  before: number;
  after: number;
  /** The part of a share left over. */
  fraction: number;
}

/**
 * What the journal line of a split answer and its cash entry say: the
 * owner's answer and cash, the data's ratio, and the shares the book held.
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
    /** The data's ratio. */
    numerator: number;
    denominator: number;
    cashUsd: number;
    notAtBroker: boolean;
  },
  shares: SplitShares,
): { summary: string; rationale: string; cashNote: string } {
  const text = journalText(language);
  const ratio = { numerator, denominator };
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
    rationale: text.say(
      `${String(shares.before)} shares held at the open of ${date}, ${String(numerator)} new for ${String(denominator)} old, as the fund's brokerage account shows it${withCash ? `, with ${formatUsd(cashUsd)} for ${shares.fraction.toFixed(4)} of a share` : ""}.`,
      `${date} 开盘时持有 ${String(shares.before)} 股，每 ${String(denominator)} 股旧股换 ${String(numerator)} 股新股，与基金的券商账户一致${withCash ? `，${shares.fraction.toFixed(4)} 股零股折现 ${formatUsd(cashUsd)}` : ""}。`,
    ),
    cashNote,
  };
}

/** The shares of a split that waits, as `splitLine` takes them. */
export function waitingShares(split: WaitingSplit): SplitShares {
  return {
    before: split.sharesBefore,
    after: split.sharesAfter,
    fraction: split.fractionalShares,
  };
}

/**
 * Stores the owner's answer to a split that waits: the data's ratio, or 1
 * for 1 when the broker shows no split, and the cash for a part of a share.
 * Returns what its journal line says.
 */
export async function storeSplitAnswer(
  tx: FundDb,
  split: WaitingSplit,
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
    waitingShares(split),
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

/**
 * Confirms a split that waits for the owner, as the broker shows it: the
 * book splits the position from the open of the split's date, at the
 * ratio of the data, and the cash for the part of a share enters on that
 * date. This is the only way a split enters the book, and each one enters
 * once.
 */
export async function recordSplit(
  db: FundDb,
  {
    symbol,
    date,
    cashUsd,
    notAtBroker = false,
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
    const waiting = await splitToAnswer(tx, { symbol, date, today });
    const line = await storeSplitAnswer(tx, waiting, {
      cashUsd,
      notAtBroker,
      language,
      now,
    });
    await tx.insert(journalEntries).values({
      meetingId: null,
      date,
      symbol,
      kind: "split",
      orderId: null,
      entryKey: entryKey.split(symbol, date),
      ...line,
    });
    await checkBook(tx);
    await rewriteBookLines(tx, { language, today });
    return {
      sharesAfter: notAtBroker ? waiting.sharesBefore : waiting.sharesAfter,
    };
  });
}
