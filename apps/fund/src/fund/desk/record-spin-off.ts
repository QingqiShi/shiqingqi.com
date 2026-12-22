import { runTransaction } from "@tuja/server-db/run-transaction";
import { and, eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import {
  cashEntries,
  instruments,
  tradeLogEntries,
  spinOffs,
} from "../fund-schema.ts";
import { addDays } from "../ledger/add-days.ts";
import { checkBook } from "../ledger/check-book.ts";
import { loadLedger } from "../ledger/load-ledger.ts";
import { loadUnconfirmedSplits } from "../ledger/load-unconfirmed-splits.ts";
import { lockBook } from "../ledger/lock-book.ts";
import { roundCents } from "../ledger/round-cents.ts";
import type { UnconfirmedSplit } from "../ledger/unconfirmed-splits.ts";
import { sharesHeldAtOpen } from "../ledger/waiting-dividends.ts";
import { ensurePrices } from "../market/ensure-prices.ts";
import { exchangeDate } from "../market/exchange-date.ts";
import { getCloses } from "../market/get-closes.ts";
import type { MarketProvider } from "../market/types.ts";
import { formatPrice, formatUsd } from "../orders/format-price.ts";
import type { ReportLanguage } from "../trade-log/say-in.ts";
import { tradeLogText } from "../trade-log/trade-log-text.ts";
import { MARKET_TIME_ZONE } from "../trading-terms.ts";
import type { SpinOff } from "../types.ts";
import { confirmNoSplit } from "./confirm-no-split.ts";
import { DeskError } from "./desk-error.ts";
import {
  deskText,
  FRACTION_CASH,
  notAStock,
  unknownTicker,
} from "./desk-text.ts";
import { entryKey } from "./entry-key.ts";
import { rewriteBookLines } from "./rewrite-book-lines.ts";

export interface RecordSpinOffInput {
  /** The stock the fund held. Its company spun off the new company. */
  parentSymbol: string;
  /** The date from whose open the fund held the new shares. */
  date: string;
  /** The Yahoo symbol of the new company. */
  newSymbol: string;
  /** The whole shares of the new company that the broker shows. */
  shares: number;
  /** USD the broker paid for a fractional share, or zero when it paid none. */
  cashUsd: number;
  provider: MarketProvider;
  language?: ReportLanguage;
  now?: Date;
}

export function spinOffCashKey(
  parentSymbol: string,
  date: string,
  newSymbol: string,
): string {
  return `spin_off_cash:${parentSymbol}:${date}:${newSymbol}`;
}

export interface RecordedSpinOff {
  name: string;
  /** The fraction of the parent's cost that moved to the spin-off's shares and cash. */
  costShare: number;
}

function alreadyRecorded({
  parentSymbol,
  date,
  newSymbol,
}: Pick<RecordSpinOffInput, "parentSymbol" | "date" | "newSymbol">) {
  return deskText(({ say, day }) =>
    say(
      `The spin-off of ${newSymbol} from ${parentSymbol} on ${day(date)} is already recorded.`,
      `${parentSymbol} 在 ${day(date)} 分拆出 ${newSymbol} 这件事已经录入过了。`,
    ),
  );
}

interface Checked {
  parentShares: number;
  /** The market data's unconfirmed split of the parent on the date, if there is one. The data source records a spin-off as a split of the parent. */
  unconfirmedSplit: UnconfirmedSplit | undefined;
}

/** Denies a spin-off that cannot be recorded in the book as it stands now. */
export async function checkSpinOff(
  db: FundDb,
  {
    parentSymbol,
    date,
    newSymbol,
  }: Pick<RecordSpinOffInput, "parentSymbol" | "date" | "newSymbol">,
  today: string,
): Promise<Checked> {
  const recorded = await db
    .select({ date: spinOffs.date })
    .from(spinOffs)
    .where(
      and(
        eq(spinOffs.parentSymbol, parentSymbol),
        eq(spinOffs.date, date),
        eq(spinOffs.newSymbol, newSymbol),
      ),
    );
  if (recorded.length > 0) {
    throw new DeskError(
      409,
      alreadyRecorded({ parentSymbol, date, newSymbol }),
    );
  }
  const unconfirmed = (await loadUnconfirmedSplits(db, { asOf: today })).filter(
    (split) => split.symbol === parentSymbol,
  );
  const earlier = unconfirmed.find((split) => split.date < date);
  if (earlier) {
    throw new DeskError(
      409,
      deskText(({ say, day }) =>
        say(
          `The split of ${parentSymbol} on ${day(earlier.date)} comes first. Answer it in the to-do, then record the spin-off.`,
          `${parentSymbol} 在 ${day(earlier.date)} 的拆股在前。请先在待办里回答它，再录入分拆。`,
        ),
      ),
    );
  }
  const ledger = await loadLedger(db);
  const parentShares = sharesHeldAtOpen(ledger, parentSymbol, date);
  if (parentShares <= 0) {
    throw new DeskError(
      409,
      deskText(({ say, day }) =>
        say(
          `The fund held no ${parentSymbol} at the open of ${day(date)}, so a spin-off from it cannot have given the fund shares.`,
          `${day(date)} 开盘时基金没有持有 ${parentSymbol}，所以它的分拆不可能给基金带来股票。`,
        ),
      ),
    );
  }
  return {
    parentShares,
    unconfirmedSplit: unconfirmed.find((split) => split.date === date),
  };
}

/** The first close on or after `date`, as traded then. */
async function closeFrom(
  db: FundDb,
  symbol: string,
  date: string,
  today: string,
): Promise<{ close: number; date: string } | null> {
  const bar = (
    await getCloses(db, [symbol], { from: date, before: addDays(today, 1) })
  )
    .get(symbol)
    ?.at(0);
  return bar && bar.close > 0 ? { close: bar.close, date: bar.date } : null;
}

/** Denies values that no spin-off can have. */
export function checkSpinOffValues(
  {
    parentSymbol,
    date,
    newSymbol,
    shares,
    cashUsd,
  }: Pick<
    RecordSpinOffInput,
    "parentSymbol" | "date" | "newSymbol" | "shares" | "cashUsd"
  >,
  today: string,
): void {
  if (!Number.isInteger(shares) || shares < 0) {
    throw new DeskError(
      400,
      deskText(({ say }) =>
        say(
          "The shares received must be a whole number, zero or more.",
          "收到的股数必须是不小于 0 的整数。",
        ),
      ),
    );
  }
  if (
    !Number.isFinite(cashUsd) ||
    cashUsd < 0 ||
    Math.abs(cashUsd * 100 - Math.round(cashUsd * 100)) > 1e-6
  ) {
    throw new DeskError(400, FRACTION_CASH);
  }
  if (shares === 0 && cashUsd === 0) {
    throw new DeskError(
      400,
      deskText(({ say }) =>
        say(
          "Enter the shares the broker shows, the cash it paid, or both.",
          "请填写券商显示的股数、支付的现金，或两者都填。",
        ),
      ),
    );
  }
  if (newSymbol === parentSymbol) {
    throw new DeskError(
      400,
      deskText(({ say }) =>
        say(
          "The new company's ticker must not be the parent's.",
          "新公司的代码不能和母公司相同。",
        ),
      ),
    );
  }
  if (date > today) {
    throw new DeskError(
      400,
      deskText(({ say, day }) =>
        say(`${day(date)} has not come yet.`, `${day(date)} 还没有到。`),
      ),
    );
  }
}

/**
 * Call it before the spin-off's transaction. It adds the new company as an
 * inactive instrument when the fund does not know it yet, and fetches the
 * prices of both stocks from the date.
 */
export async function prepareSpinOff(
  db: FundDb,
  {
    parentSymbol,
    date,
    newSymbol,
    provider,
    now,
  }: Pick<
    RecordSpinOffInput,
    "parentSymbol" | "date" | "newSymbol" | "provider"
  > & { now: Date },
): Promise<void> {
  const known = (
    await db.select().from(instruments).where(eq(instruments.symbol, newSymbol))
  ).at(0);
  if (known && known.kind !== "stock") {
    throw new DeskError(400, notAStock(newSymbol));
  }
  if (!known) {
    const profile = await provider.profile(newSymbol).catch(() => {
      throw new DeskError(
        502,
        deskText(({ say }) =>
          say(
            "The market data source did not answer, so nothing was recorded. Try again in a moment.",
            "数据源暂时没有回应，所以没有录入任何内容。请稍后再试。",
          ),
        ),
      );
    });
    if (profile === null) {
      throw new DeskError(404, unknownTicker(newSymbol));
    }
    await db
      .insert(instruments)
      .values({
        symbol: newSymbol,
        kind: "stock",
        name: profile.name,
        sector: profile.sector,
        industry: profile.industry,
      })
      .onConflictDoNothing();
  }
  // A failed price fetch must not lose what the user entered, so
  // recording goes on with the stored prices.
  await ensurePrices(db, {
    provider,
    now,
    force: true,
    wants: [newSymbol, parentSymbol].map((symbol) => ({
      symbol,
      from: date,
    })),
  }).catch(() => undefined);
}

/** A recorded spin-off as `spinOffLine` reads it. */
export type StoredSpinOff = Pick<
  SpinOff,
  | "parentSymbol"
  | "date"
  | "newSymbol"
  | "shares"
  | "cashUsd"
  | "costShare"
  | "newClose"
  | "parentClose"
>;

/**
 * Builds the text of a spin-off's trade log entry. It states what the user
 * entered, the parent's shares that the book held at the open of the date,
 * and the fraction of the cost that moved. The fraction comes from the first
 * closes on or after the date (`loadSpinOffs`).
 */
export function spinOffLine(
  language: ReportLanguage,
  {
    parentSymbol,
    date,
    newSymbol,
    shares,
    cashUsd,
    costShare,
    newClose,
    parentClose,
  }: StoredSpinOff,
  parentShares: number,
): { summary: string; rationale: string } {
  const text = tradeLogText(language);
  const priced = parentClose !== null && (shares === 0 || newClose !== null);
  const received = shares * (newClose ?? 0) + cashUsd;
  const parentValue = parentShares * (parentClose ?? 0);
  const pct = `${(costShare * 100).toFixed(2)}%`;
  return {
    summary: text.spinOff(parentSymbol, date, newSymbol, shares, cashUsd),
    rationale: [
      text.say(
        `${String(parentShares)} shares of ${parentSymbol} held at the open of ${date}. The shares and cash from the spin-off are what the fund's brokerage account shows. The ${parentSymbol} shares do not change. Each lot of ${newSymbol} from the spin-off keeps the dates of the ${parentSymbol} lot that it came from. How and when to sell ${newSymbol} is the PM's decision.`,
        `${date} 开盘时持有 ${parentSymbol} ${String(parentShares)} 股；分拆所得与基金的券商账户一致。${parentSymbol} 的股数不变。分拆得到的每批 ${newSymbol} 沿用它所来自的那批 ${parentSymbol} 的日期。${newSymbol} 怎么卖、什么时候卖，由基金经理决定。`,
      ),
      priced
        ? text.say(
            `${pct} of the cost of ${parentSymbol} moved to the shares and cash from the spin-off. They are worth ${formatUsd(roundCents(received))} (${String(shares)} × ${formatPrice(newClose ?? 0)}${cashUsd > 0 ? ` + ${formatUsd(cashUsd)} in cash` : ""}), and the ${parentSymbol} shares are worth ${formatUsd(roundCents(parentValue))} (${String(parentShares)} × ${formatPrice(parentClose)}), both at the first closes on or after ${date}.`,
            `${parentSymbol} 成本的 ${pct} 转给了分拆所得：所得 ${formatUsd(roundCents(received))}（${String(shares)} × ${formatPrice(newClose ?? 0)}${cashUsd > 0 ? ` + 现金 ${formatUsd(cashUsd)}` : ""}），${parentSymbol} 市值 ${formatUsd(roundCents(parentValue))}（${String(parentShares)} × ${formatPrice(parentClose)}），按 ${date} 当天或之后的第一个收盘价。`,
          )
        : text.say(
            `When this line was written, no close of ${parentClose === null ? parentSymbol : newSymbol} on or after ${date} was stored. Until the first closes on or after ${date} are stored, ${newSymbol} is in the book at zero cost and ${parentSymbol} keeps all its cost. After they are stored, the fraction of the cost that moves is worked out from them.`,
            `写下这一行时，还没有存下 ${parentClose === null ? parentSymbol : newSymbol} 在 ${date} 当天或之后的收盘价。在 ${date} 当天或之后的第一个收盘价存下之前，${newSymbol} 按零成本入账，${parentSymbol} 保留全部成本；存下之后，按这些收盘价算出转移的成本比例。`,
          ),
    ].join("\n\n"),
  };
}

/**
 * Runs the spin-off's checks, then stores it inside the caller's transaction.
 * It stores the fraction of the parent's cost that moves (from the first
 * closes on or after the date), the "no split" answer to the market data's
 * split of the parent on that date (if there is one), and the cash for a
 * fractional share. Returns the new company's name, the cost fraction and the
 * text of the trade log entry.
 */
export async function storeSpinOff(
  tx: FundDb,
  input: Pick<
    RecordSpinOffInput,
    "parentSymbol" | "date" | "newSymbol" | "shares" | "cashUsd"
  >,
  {
    today,
    language,
    now,
  }: { today: string; language: ReportLanguage; now: Date },
): Promise<RecordedSpinOff & { line: { summary: string; rationale: string } }> {
  const { parentSymbol, date, newSymbol, shares, cashUsd } = input;
  const { parentShares, unconfirmedSplit } = await checkSpinOff(
    tx,
    input,
    today,
  );
  const name =
    (
      await tx
        .select({ name: instruments.name })
        .from(instruments)
        .where(eq(instruments.symbol, newSymbol))
    ).at(0)?.name ?? newSymbol;
  const newClose =
    shares > 0 ? await closeFrom(tx, newSymbol, date, today) : null;
  const parentClose = await closeFrom(tx, parentSymbol, date, today);
  const priced = parentClose !== null && (shares === 0 || newClose !== null);
  const received = shares * (newClose?.close ?? 0) + cashUsd;
  const parentValue = parentShares * (parentClose?.close ?? 0);
  const costShare = priced ? received / (received + parentValue) : 0;
  const cashCostShare = received > 0 ? cashUsd / received : 0;
  const row = {
    parentSymbol,
    date,
    newSymbol,
    shares,
    cashUsd,
    costShare,
    cashCostShare,
    newClose: newClose?.close ?? null,
    parentClose: parentClose?.close ?? null,
  };
  const stored = await tx
    .insert(spinOffs)
    .values({ ...row, recordedAt: now })
    .onConflictDoNothing()
    .returning({ date: spinOffs.date });
  if (stored.length === 0) throw new DeskError(409, alreadyRecorded(input));
  if (unconfirmedSplit) {
    await confirmNoSplit(tx, { split: unconfirmedSplit, language, now });
  }
  if (cashUsd > 0) {
    await tx.insert(cashEntries).values({
      date,
      kind: "spin_off_cash",
      amountUsd: cashUsd,
      symbol: newSymbol,
      dedupeKey: spinOffCashKey(parentSymbol, date, newSymbol),
      note: `Part of a share of ${newSymbol} from the spin-off of ${parentSymbol}`,
    });
  }
  return { name, costShare, line: spinOffLine(language, row, parentShares) };
}

/**
 * Records a spin-off as the broker shows it. From the open of `date` the
 * book holds `shares` of the new company. They are spread over the lots of
 * the parent, and each keeps the dates of its parent lot. `cashUsd`, the cash
 * for a fractional share, enters cash on `date`. A fraction of the parent's
 * cost moves to the new shares and cash, in proportion to their value at the
 * first closes on or after `date`. The fraction is stored when the spin-off
 * is recorded. If those closes are not stored yet, the stored fraction is
 * zero, and `loadSpinOffs` works out the real one once they are. The new
 * company becomes an instrument of the fund when it is not one yet. When the
 * market data shows the spin-off as a split of the parent on `date`, that
 * split is answered with "no split". Recording is the only way a spin-off
 * enters the book, and each spin-off can be recorded once.
 */
export async function recordSpinOff(
  db: FundDb,
  input: RecordSpinOffInput,
): Promise<RecordedSpinOff> {
  const {
    parentSymbol,
    date,
    newSymbol,
    provider,
    language = "zh",
    now = new Date(),
  } = input;
  const today = exchangeDate(now, MARKET_TIME_ZONE);
  checkSpinOffValues(input, today);
  await checkSpinOff(db, input, today);
  await prepareSpinOff(db, {
    parentSymbol,
    date,
    newSymbol,
    provider,
    now,
  });
  return runTransaction(db, async (tx) => {
    await lockBook(tx);
    const { line, ...recorded } = await storeSpinOff(tx, input, {
      today,
      language,
      now,
    });
    await tx.insert(tradeLogEntries).values({
      teamSessionId: null,
      date,
      symbol: newSymbol,
      kind: "spin_off",
      orderId: null,
      entryKey: entryKey.spinOff(parentSymbol, date, newSymbol),
      ...line,
    });
    await checkBook(tx);
    await rewriteBookLines(tx, { language, today });
    return recorded;
  });
}
