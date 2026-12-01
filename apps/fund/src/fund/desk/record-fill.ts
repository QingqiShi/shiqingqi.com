import { runTransaction } from "@tuja/server-db/run-transaction";
import { and, eq, gte, inArray } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { fills, journalEntries, meetings, orders } from "../fund-schema.ts";
import { GUARDRAILS, MARKET_TIME_ZONE } from "../guardrails.ts";
import { journalText } from "../journal/journal-text.ts";
import type { ReportLanguage } from "../journal/say-in.ts";
import { checkBook } from "../ledger/check-book.ts";
import { derivePortfolio } from "../ledger/derive-portfolio.ts";
import { loadLedger } from "../ledger/load-ledger.ts";
import { loadWaitingSplits } from "../ledger/load-waiting-splits.ts";
import { lockBook } from "../ledger/lock-book.ts";
import { exchangeDate } from "../market/exchange-date.ts";
import { formatPrice, formatUsd } from "../orders/format-price.ts";
import type { Order } from "../types.ts";
import { DeskError } from "./desk-error.ts";
import { deskText, NO_SUCH_ORDER, orderNotOpen } from "./desk-text.ts";
import { entryKey } from "./entry-key.ts";
import { rewriteBookLines } from "./rewrite-book-lines.ts";

const PRICE_TOLERANCE = 1e-6;

export interface RecordFillInput {
  orderId: string;
  quantity: number;
  /** USD per share. */
  price: number;
  /** The broker's commission for the fill, in USD, as the owner saw it. */
  fee: number;
  filledOn: string;
  language?: ReportLanguage;
  now?: Date;
}

/** The values of a fill that the owner enters. */
export type FillValues = Pick<
  RecordFillInput,
  "quantity" | "price" | "fee" | "filledOn"
>;

/**
 * The statuses of an order that was live at the broker and can have filled:
 * an open order, and one that expired or that the PM cancelled, since a day
 * that counted as not filled can have filled after all. An order that the
 * risk officer never approved was never at the broker.
 */
const LIVED: readonly Order["status"][] = ["open", "expired", "cancelled"];

/**
 * Refuses a fill that the order cannot have had. `editing` is the id of the
 * order's own fill that the values replace: the order is then filled by it,
 * and a sell's shares are counted without it.
 */
export async function checkFill(
  tx: FundDb,
  order: Order,
  { quantity, price, fee, filledOn }: FillValues,
  { today, editing }: { today: string; editing?: string },
): Promise<void> {
  if (
    editing === undefined &&
    (!LIVED.includes(order.status) || order.signoffVerdict !== "approve")
  ) {
    throw new DeskError(409, orderNotOpen(order));
  }
  if (!Number.isInteger(quantity) || quantity < 1) {
    throw new DeskError(
      400,
      deskText(({ say }) =>
        say(
          "The quantity must be a whole number of at least 1.",
          "股数必须是不小于 1 的整数。",
        ),
      ),
    );
  }
  if (quantity > order.quantity) {
    throw new DeskError(
      400,
      deskText(({ say, count }) =>
        say(
          `The order is for ${count(order.quantity)} shares; a fill cannot be larger.`,
          `这笔订单是 ${count(order.quantity)} 股，成交股数不能更多。`,
        ),
      ),
    );
  }
  if (filledOn < order.placedFor || filledOn > order.validUntil) {
    throw new DeskError(
      400,
      deskText(({ say, day }) =>
        say(
          `The order lives from ${day(order.placedFor)} to ${day(order.validUntil)}; ${day(filledOn)} is outside it.`,
          `这笔订单的有效期是 ${day(order.placedFor)} 至 ${day(order.validUntil)}，${day(filledOn)} 不在其中。`,
        ),
      ),
    );
  }
  if (filledOn > today) {
    throw new DeskError(
      400,
      deskText(({ say, day }) =>
        say(
          `${day(filledOn)} has not come yet.`,
          `${day(filledOn)} 还没有到。`,
        ),
      ),
    );
  }
  const cancelledOn = await cancelDate(tx, order);
  if (cancelledOn !== null && filledOn > cancelledOn) {
    throw new DeskError(
      400,
      deskText(({ say, day }) =>
        say(
          `The order was cancelled on ${day(cancelledOn)}, so it can only have filled on or before that day; ${day(filledOn)} is later.`,
          `这笔订单在 ${day(cancelledOn)} 撤单，只可能在那天或之前成交；${day(filledOn)} 比那天晚。`,
        ),
      ),
    );
  }
  if (!Number.isFinite(price) || price <= 0) {
    throw new DeskError(
      400,
      deskText(({ say }) =>
        say("The price must be above zero.", "成交价必须大于 0。"),
      ),
    );
  }
  if (
    !Number.isFinite(fee) ||
    fee < 0 ||
    Math.abs(fee * 100 - Math.round(fee * 100)) > 1e-6
  ) {
    throw new DeskError(
      400,
      deskText(({ say }) =>
        say(
          "The commission must be zero or more, in whole cents.",
          "手续费必须不小于 0，精确到美分。",
        ),
      ),
    );
  }
  const worse =
    order.side === "buy"
      ? price > order.limitPrice * (1 + PRICE_TOLERANCE)
      : price < order.limitPrice * (1 - PRICE_TOLERANCE);
  if (worse) {
    throw new DeskError(
      400,
      deskText(({ say, side }) =>
        say(
          `A limit order to ${side(order.side)} at ${formatPrice(order.limitPrice)} cannot fill at ${formatPrice(price)}.`,
          `限价 ${formatPrice(order.limitPrice)} 的${side(order.side)}单不可能以 ${formatPrice(price)} 成交。`,
        ),
      ),
    );
  }
  if (order.side === "buy") return;

  const waitingSplit = (await loadWaitingSplits(tx, { asOf: today })).find(
    (split) => split.symbol === order.symbol && split.date <= filledOn,
  );
  if (waitingSplit) {
    throw new DeskError(
      409,
      deskText(({ say, day }) =>
        say(
          `The split of ${order.symbol} on ${day(waitingSplit.date)} waits for your confirmation. Confirm it on the Desk first: until then the book counts these shares in the units before the split.`,
          `${order.symbol} 在 ${day(waitingSplit.date)} 的拆股还等你确认。请先在交易台确认：在那之前，账本按拆股前的单位计算这些股票。`,
        ),
      ),
    );
  }
  const ledger = await loadLedger(tx);
  const position = derivePortfolio({
    ...ledger,
    fills: ledger.fills.filter((fill) => fill.id !== editing),
    cashEntries: [],
    asOf: filledOn,
  }).positions.find((p) => p.symbol === order.symbol);
  const unlocked = position?.unlockedQuantity ?? 0;
  if (quantity > unlocked) {
    throw new DeskError(
      409,
      deskText(({ say, day, count }) =>
        say(
          `On ${day(filledOn)} the fund could sell only ${count(unlocked)} ${order.symbol}: the other shares were still in their ${String(GUARDRAILS.minHoldDays)}-day hold or not owned.`,
          `${day(filledOn)} 基金最多只能卖出 ${count(unlocked)} 股 ${order.symbol}：其余股票还在 ${String(GUARDRAILS.minHoldDays)} 天持有期内，或者基金并不持有。`,
        ),
      ),
    );
  }
}

/**
 * The date of the meeting that cancelled the order; null when none did. The
 * order may still have been working at the broker on that day, so its last
 * possible fill is on that date.
 */
export async function cancelDate(
  tx: FundDb,
  order: Pick<Order, "cancelInMeetingId">,
): Promise<string | null> {
  if (order.cancelInMeetingId === null) return null;
  const meeting = (
    await tx
      .select({ date: meetings.date })
      .from(meetings)
      .where(eq(meetings.id, order.cancelInMeetingId))
  ).at(0);
  return meeting?.date ?? null;
}

/** What the order says after a fill of `quantity`: a note when only a part filled. */
function partialNote(
  language: ReportLanguage,
  order: Pick<Order, "quantity">,
  quantity: number,
): string | null {
  if (quantity >= order.quantity) return null;
  return journalText(language).say(
    `Partial fill: ${String(quantity)} of ${String(order.quantity)} shares. The rest of the order ended.`,
    `部分成交：${String(order.quantity)} 股中成交 ${String(quantity)} 股，其余部分已终止。`,
  );
}

/** The journal line of a fill, from the order and the values the owner entered. */
export function fillLine(
  language: ReportLanguage,
  order: Order,
  { quantity, price, fee, filledOn }: FillValues,
): { date: string; summary: string; rationale: string } {
  const text = journalText(language);
  return {
    date: filledOn,
    summary: text.filled(order, quantity, price, fee, filledOn),
    rationale: [
      text.say(
        `Limit ${formatPrice(order.limitPrice)}, filled at ${formatPrice(price)}, commission ${formatUsd(fee)}.`,
        `限价 ${formatPrice(order.limitPrice)}，成交价 ${formatPrice(price)}，手续费 ${formatUsd(fee)}。`,
      ),
      partialNote(language, order, quantity) ?? "",
      `**${text.whyPlaced}**\n\n${order.rationale}`,
    ]
      .filter(Boolean)
      .join("\n\n"),
  };
}

/**
 * Makes the order filled by a fill on `filledOn`, and deletes its lines
 * that said it did not fill on that day or later, because the team reads
 * the trade log as what the book holds. The PM's cancellation stays.
 */
export async function markFilled(
  tx: FundDb,
  order: Order,
  { quantity, filledOn }: Pick<FillValues, "quantity" | "filledOn">,
  { language, now }: { language: ReportLanguage; now: Date },
): Promise<void> {
  await tx
    .update(orders)
    .set({
      status: "filled",
      checkedThrough: filledOn,
      resolvedAt: now,
      statusNote: partialNote(language, order, quantity),
    })
    .where(eq(orders.id, order.id));
  await tx
    .delete(journalEntries)
    .where(
      and(
        eq(journalEntries.orderId, order.id),
        inArray(journalEntries.kind, ["not_filled", "expired"]),
        gte(journalEntries.date, filledOn),
      ),
    );
}

/**
 * Records that an order traded, with the commission the owner enters: an
 * open order, or one that expired or was cancelled, on a session in which
 * it was live. A quantity below the order's is a partial fill, and the rest
 * of the order ends with it.
 */
export async function recordFill(
  db: FundDb,
  {
    orderId,
    quantity,
    price,
    fee,
    filledOn,
    language = "zh",
    now = new Date(),
  }: RecordFillInput,
): Promise<{ fillId: string }> {
  const today = exchangeDate(now, MARKET_TIME_ZONE);
  const values = { quantity, price, fee, filledOn };
  return runTransaction(db, async (tx) => {
    await lockBook(tx);
    const order = (
      await tx.select().from(orders).where(eq(orders.id, orderId)).for("update")
    ).at(0);
    if (!order) throw new DeskError(404, NO_SUCH_ORDER);
    await checkFill(tx, order, values, { today });

    const [fill] = await tx
      .insert(fills)
      .values({
        orderId,
        symbol: order.symbol,
        side: order.side,
        ...values,
      })
      .returning({ id: fills.id });
    await markFilled(tx, order, values, { language, now });
    await tx.insert(journalEntries).values({
      meetingId: null,
      symbol: order.symbol,
      kind: "filled",
      orderId,
      entryKey: entryKey.fill(fill.id),
      ...fillLine(language, order, values),
    });
    await checkBook(tx);
    await rewriteBookLines(tx, { language, today });
    return { fillId: fill.id };
  });
}
