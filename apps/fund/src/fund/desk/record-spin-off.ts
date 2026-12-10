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
  /** The stock the fund held, whose company gave the shares. */
  parentSymbol: string;
  /** The date the new shares were the fund's, at the open. */
  date: string;
  /** The Yahoo symbol of the new company. */
  newSymbol: string;
  /** The whole shares of the new company that the broker shows. */
  shares: number;
  /** USD the broker paid for the part of a share; zero when none. */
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
  /** The part of the parent's cost that moved to what the spin-off gave. */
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
  /** A split of the data of the parent on the date: the source records a spin-off so. */
  unconfirmedSplit: UnconfirmedSplit | undefined;
}

/** Denies a spin-off that cannot enter the book as it is now. */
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
          `The split of ${parentSymbol} on ${day(earlier.date)} comes first. Answer it on the Desk, then record the spin-off.`,
          `${parentSymbol} 在 ${day(earlier.date)} 的拆股在前。请先在交易台回答它，再录入分拆。`,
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
          `The fund held no ${parentSymbol} at the open of ${day(date)}, so a spin-off of it cannot have given the fund shares.`,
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
 * Before the transaction of a spin-off: the new company becomes an
 * instrument (an inactive one when the fund does not know it), and the
 * prices of both stocks are fetched from the date.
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
  // A failed fetch must not lose the user's entry: the record goes on
  // with the prices that are stored.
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
 * What the trade log entry of a spin-off says: what the user entered, the
 * parent's shares that the book held at the open of the date, and the part
 * of the cost that moved, from the first closes on or after the date
 * (`loadSpinOffs`).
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
        `${String(parentShares)} ${parentSymbol} held at the open of ${date}. What the spin-off gave is as the fund's brokerage account shows it. The ${parentSymbol} shares do not change. Each lot of ${newSymbol} from the spin-off keeps the dates of the ${parentSymbol} lot it came from. How and when to sell ${newSymbol} is the PM's decision.`,
        `${date} 开盘时持有 ${parentSymbol} ${String(parentShares)} 股；分拆所得与基金的券商账户一致。${parentSymbol} 的股数不变。分拆得到的每批 ${newSymbol} 沿用它所来自的那批 ${parentSymbol} 的日期。${newSymbol} 怎么卖、什么时候卖，由基金经理决定。`,
      ),
      priced
        ? text.say(
            `${pct} of the cost of ${parentSymbol} moved to what the spin-off gave: ${formatUsd(roundCents(received))} received (${String(shares)} × ${formatPrice(newClose ?? 0)}${cashUsd > 0 ? ` + ${formatUsd(cashUsd)} in cash` : ""}) against ${formatUsd(roundCents(parentValue))} of ${parentSymbol} (${String(parentShares)} × ${formatPrice(parentClose)}), at the first closes on or after ${date}.`,
            `${parentSymbol} 成本的 ${pct} 转给了分拆所得：所得 ${formatUsd(roundCents(received))}（${String(shares)} × ${formatPrice(newClose ?? 0)}${cashUsd > 0 ? ` + 现金 ${formatUsd(cashUsd)}` : ""}），${parentSymbol} 市值 ${formatUsd(roundCents(parentValue))}（${String(parentShares)} × ${formatPrice(parentClose)}），按 ${date} 当天或之后的第一个收盘价。`,
          )
        : text.say(
            `When this line was written, no close of ${parentClose === null ? parentSymbol : newSymbol} on or after ${date} was stored. Until the first closes on or after ${date} are stored, ${newSymbol} is in the book at zero cost and ${parentSymbol} keeps all its cost; from then on, the part of the cost that moves is worked out from them.`,
            `写下这一行时，还没有存下 ${parentClose === null ? parentSymbol : newSymbol} 在 ${date} 当天或之后的收盘价。在 ${date} 当天或之后的第一个收盘价存下之前，${newSymbol} 按零成本入账，${parentSymbol} 保留全部成本；存下之后，按这些收盘价算出转移的成本比例。`,
          ),
    ].join("\n\n"),
  };
}

/**
 * Stores a spin-off inside the caller's transaction, after its checks: the
 * part of the parent's cost that moves, from the first closes on or after
 * the date, the answer of no split to a split of the data of the parent on
 * the date, and the cash for a part of a share. Returns what its trade log
 * entry says.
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
 * Records a spin-off as the broker shows it: from the open of `date` the
 * book holds `shares` of the new company, spread over the lots of the
 * parent with their dates, and `cashUsd` for the part of a share enters
 * cash on that date. A part of the parent's cost moves to what the
 * spin-off gave, in proportion to its value at the first closes on or
 * after the date; it is fixed now, and stays so. The new company becomes
 * an instrument of the fund when it is not one. When the data shows the spin-off as a split of the
 * parent on the date, that split is answered as no split. This is the only
 * way a spin-off enters the book, and each one enters once.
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
