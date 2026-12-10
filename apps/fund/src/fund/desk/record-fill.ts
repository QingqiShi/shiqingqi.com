import { runTransaction } from "@tuja/server-db/run-transaction";
import { and, desc, eq, inArray, ne } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { fills, tradeLogEntries, orderNotes, orders } from "../fund-schema.ts";
import { checkBook } from "../ledger/check-book.ts";
import { derivePortfolio } from "../ledger/derive-portfolio.ts";
import { loadConfirmedSplits } from "../ledger/load-confirmed-splits.ts";
import { loadLedger } from "../ledger/load-ledger.ts";
import { loadUnconfirmedSplits } from "../ledger/load-unconfirmed-splits.ts";
import { lockBook } from "../ledger/lock-book.ts";
import { roundCents } from "../ledger/round-cents.ts";
import { exchangeDate } from "../market/exchange-date.ts";
import {
  formatPrice,
  formatShares,
  formatUsd,
} from "../orders/format-price.ts";
import {
  orderUnits,
  type OrderUnits,
  type UnitsFill,
} from "../orders/order-units.ts";
import { statusNow } from "../orders/status-now.ts";
import type { ReportLanguage } from "../trade-log/say-in.ts";
import { tradeLogText } from "../trade-log/trade-log-text.ts";
import { TRADING_TERMS, MARKET_TIME_ZONE } from "../trading-terms.ts";
import type { Order } from "../types.ts";
import { cancelDates } from "./cancel-dates.ts";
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
  /** The broker's commission for the fill, in USD, as the user saw it; the book keeps it to the cent. */
  fee: number;
  filledOn: string;
  /** A note for the team that the user leaves with the fill. */
  note?: string;
  /** The ids of the order's fills that the form showed when it opened. */
  seen?: readonly string[];
  language?: ReportLanguage;
  now?: Date;
}

/** The values of a fill that the user enters. */
export type FillValues = Pick<
  RecordFillInput,
  "quantity" | "price" | "fee" | "filledOn"
>;

/**
 * The statuses of an order that was open at the broker and can still take
 * a fill: an open order, and one that expired or that the PM cancelled,
 * since the user can record a fill made before the end late. An order that
 * the risk officer never approved was never at the broker.
 */
const LIVED: readonly Order["status"][] = ["open", "expired", "cancelled"];

/** The order's fills, less the fill `except`. */
async function orderFills(
  tx: FundDb,
  orderId: string,
  except?: string,
): Promise<UnitsFill[]> {
  return tx
    .select({ quantity: fills.quantity, filledOn: fills.filledOn })
    .from(fills)
    .where(
      and(
        eq(fills.orderId, orderId),
        except === undefined ? undefined : ne(fills.id, except),
      ),
    );
}

/**
 * Denies a fill that the order cannot have had. `editing` is the id of the
 * order's own fill that the values replace: the shares still open and a
 * sell's shares are then counted without it. The fill is in the share
 * units of its date, so the order is read in them (`orderUnits`), and
 * gives them back.
 */
export async function checkFill(
  tx: FundDb,
  order: Order,
  { quantity, price, fee, filledOn }: FillValues,
  { today, editing }: { today: string; editing?: string },
): Promise<OrderUnits> {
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
  const units = orderUnits(
    order,
    await orderFills(tx, order.id, editing),
    await loadConfirmedSplits(tx),
    filledOn,
  );
  const { filled, open } = units;
  if (quantity > open) {
    throw new DeskError(
      400,
      deskText(({ say, count }) =>
        filled === 0
          ? say(
              `The order is for ${count(units.quantity)} shares; a fill cannot be larger.`,
              `这笔订单是 ${count(units.quantity)} 股，成交股数不能更多。`,
            )
          : say(
              `${count(filled)} of the order's ${count(units.quantity)} shares are already recorded as filled, so this fill can be at most ${count(open)}.`,
              `这笔订单 ${count(units.quantity)} 股里已经录入成交 ${count(filled)} 股，这笔成交最多 ${count(open)} 股。`,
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
  if (!Number.isFinite(fee) || fee < 0) {
    throw new DeskError(
      400,
      deskText(({ say }) =>
        say("The commission must be zero or more.", "手续费必须不小于 0。"),
      ),
    );
  }
  const worse =
    order.side === "buy"
      ? price > units.limitPrice * (1 + PRICE_TOLERANCE)
      : price < units.limitPrice * (1 - PRICE_TOLERANCE);
  if (worse) {
    throw new DeskError(
      400,
      deskText(({ say, side }) =>
        say(
          `A limit order to ${side(order.side)} at ${formatPrice(units.limitPrice)} cannot fill at ${formatPrice(price)}.`,
          `限价 ${formatPrice(units.limitPrice)} 的${side(order.side)}单不可能以 ${formatPrice(price)} 成交。`,
        ),
      ),
    );
  }
  if (order.side === "buy") return units;

  const unconfirmedSplit = (
    await loadUnconfirmedSplits(tx, { asOf: today })
  ).find((split) => split.symbol === order.symbol && split.date <= filledOn);
  if (unconfirmedSplit) {
    throw new DeskError(
      409,
      deskText(({ say, day }) =>
        say(
          `The split of ${order.symbol} on ${day(unconfirmedSplit.date)} waits for your confirmation. Confirm it on the Desk first: until then the book counts these shares in the units before the split.`,
          `${order.symbol} 在 ${day(unconfirmedSplit.date)} 的拆股还等你确认。请先在交易台确认：在那之前，账本按拆股前的单位计算这些股票。`,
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
  const sellable = position?.sellableQuantity ?? 0;
  if (quantity > sellable) {
    throw new DeskError(
      409,
      deskText(({ say, day, count }) =>
        say(
          `On ${day(filledOn)} the fund could sell only ${count(sellable)} ${order.symbol}: the other shares were still in their ${String(TRADING_TERMS.minHoldDays)}-day minimum holding period or not owned.`,
          `${day(filledOn)} 基金最多只能卖出 ${count(sellable)} 股 ${order.symbol}：其余股票还在 ${String(TRADING_TERMS.minHoldDays)} 天持有期内，或者基金并不持有。`,
        ),
      ),
    );
  }
  return units;
}

/** The date of the PM's cancel of the order (`cancelDates`); null when no one cancelled it. */
export async function cancelDate(
  tx: FundDb,
  order: Pick<Order, "id" | "cancelInTeamSessionId">,
): Promise<string | null> {
  return (await cancelDates(tx, [order])).get(order.id) ?? null;
}

/** A note when the fill is only a part of the order, in the units of the fill's date. */
function partialNote(
  language: ReportLanguage,
  order: Pick<Order, "quantity">,
  quantity: number,
): string | null {
  if (quantity >= order.quantity) return null;
  return tradeLogText(language).say(
    `A part of the order: ${formatShares(quantity)} of its ${formatShares(order.quantity)} shares.`,
    `订单的一部分：${formatShares(order.quantity)} 股中的 ${formatShares(quantity)} 股。`,
  );
}

/** The trade log entry of a fill, from the order in the units of the fill's date (`checkFill`) and the values the user entered. */
export function fillLine(
  language: ReportLanguage,
  stored: Order,
  units: Pick<OrderUnits, "quantity" | "limitPrice">,
  { quantity, price, fee, filledOn }: FillValues,
): { date: string; summary: string; rationale: string } {
  const text = tradeLogText(language);
  const order = {
    ...stored,
    quantity: units.quantity,
    limitPrice: units.limitPrice,
  };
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
 * Sets the order's status from its fills: filled once they add up to its
 * quantity, and then its written expiry goes, because the team reads the
 * trade log as what the book holds; else cancelled when the PM cancelled
 * it, else as it was live (open, or a stored expiry), which reads as
 * expired once its last day has passed. An order that an earlier version
 * ended after a part fill is stored filled with a note (this version
 * writes no note on a filled order), and stays ended whatever is edited.
 */
export async function settleOrder(
  tx: FundDb,
  order: Order,
  { now }: { now: Date },
): Promise<Order["status"]> {
  if (order.status === "filled" && order.statusNote !== null) return "filled";
  const recorded = await orderFills(tx, order.id);
  const full =
    recorded.length > 0 &&
    orderUnits(order, recorded, await loadConfirmedSplits(tx)).open === 0;
  const status: Order["status"] = full
    ? "filled"
    : order.cancelInTeamSessionId !== null
      ? "cancelled"
      : order.status === "expired"
        ? "expired"
        : "open";
  if (status === order.status) return status;
  await tx
    .update(orders)
    .set({
      status,
      resolvedAt: status === "open" ? null : (order.resolvedAt ?? now),
      statusNote: status === "cancelled" ? order.cancelReason : null,
    })
    .where(eq(orders.id, order.id));
  if (full) {
    await tx
      .delete(tradeLogEntries)
      .where(
        and(
          eq(tradeLogEntries.orderId, order.id),
          eq(tradeLogEntries.kind, "expired"),
        ),
      );
  }
  return status;
}

/**
 * Sets again the status of each order of `symbol` that has a fill, after
 * the user changed its splits: a split can leave nothing open of an
 * order that a part fill left open, and taking the split out opens it again.
 * A cancelled or expired order has ended and stays as it is.
 */
export async function settleOrdersOf(
  tx: FundDb,
  symbol: string,
  { now }: { now: Date },
): Promise<void> {
  const withFills = await tx
    .select()
    .from(orders)
    .where(
      and(
        eq(orders.symbol, symbol),
        inArray(orders.id, tx.select({ id: fills.orderId }).from(fills)),
      ),
    );
  const today = exchangeDate(now, MARKET_TIME_ZONE);
  for (const order of withFills) {
    const status = statusNow(order, today);
    if (status === "cancelled" || status === "expired") continue;
    await settleOrder(tx, order, { now });
  }
}

/** The denial of a fill when another was recorded on the order since the form opened: the form then changes that one. */
function recordedMeanwhile(fill: typeof fills.$inferSelect): DeskError {
  return new DeskError(
    409,
    deskText(({ say, day, count }) =>
      say(
        `Since this form opened, a fill of this order was recorded: ${count(fill.quantity)} shares at ${formatPrice(fill.price)}, commission ${formatUsd(fill.fee)}, on ${day(fill.filledOn)}. The form now changes that fill: save to replace it with what you entered, or close the form to keep it.`,
        `这张表单打开之后，这笔订单已经录入了一笔成交：${day(fill.filledOn)}，${count(fill.quantity)} 股，成交价 ${formatPrice(fill.price)}，手续费 ${formatUsd(fill.fee)}。表单现在改的就是这笔成交：保存会把它换成你填的值，关掉表单则保持原样。`,
      ),
    ),
    { fillId: fill.id, fee: fill.fee },
  );
}

/** Stores the note that the user leaves with a fill; with `once`, not when the order already has the same note. */
export async function leaveNote(
  tx: FundDb,
  {
    orderId,
    note,
    now,
    once = false,
  }: { orderId: string; note?: string; now: Date; once?: boolean },
): Promise<void> {
  const body = note?.trim() ?? "";
  if (body === "") return;
  if (once) {
    const left = await tx
      .select({ id: orderNotes.id })
      .from(orderNotes)
      .where(and(eq(orderNotes.orderId, orderId), eq(orderNotes.body, body)));
    if (left.length > 0) return;
  }
  await tx.insert(orderNotes).values({ orderId, body, createdAt: now });
}

/**
 * Records that an order traded, with the commission the user enters: an
 * open order, or one that expired or was cancelled, on a day on which it
 * was open. A fill of fewer shares than are still open leaves the rest of
 * the order open, for more fills until it is full, expires or is
 * cancelled. A note that comes with it is stored with the order.
 *
 * When the order has a fill that the form did not show (`seen`), recorded
 * from another device or by a send whose answer was lost, nothing is
 * recorded: a fill with the same values is this one, and is given back;
 * else the denial gives the latest such fill, for the form to change.
 */
export async function recordFill(
  db: FundDb,
  {
    orderId,
    quantity,
    price,
    fee,
    filledOn,
    note,
    seen,
    language = "zh",
    now = new Date(),
  }: RecordFillInput,
): Promise<{ fillId: string; symbol: string }> {
  const today = exchangeDate(now, MARKET_TIME_ZONE);
  const values = { quantity, price, fee: roundCents(fee), filledOn };
  return runTransaction(db, async (tx) => {
    await lockBook(tx);
    const order = (
      await tx.select().from(orders).where(eq(orders.id, orderId)).for("update")
    ).at(0);
    if (!order) throw new DeskError(404, NO_SUCH_ORDER);
    if (seen !== undefined) {
      const meanwhile = (
        await tx
          .select()
          .from(fills)
          .where(eq(fills.orderId, orderId))
          .orderBy(desc(fills.createdAt))
      ).filter((fill) => !seen.includes(fill.id));
      const same = meanwhile.find(
        (fill) =>
          fill.quantity === values.quantity &&
          fill.price === values.price &&
          fill.fee === values.fee &&
          fill.filledOn === values.filledOn,
      );
      if (same) {
        await leaveNote(tx, { orderId, note, now, once: true });
        return { fillId: same.id, symbol: order.symbol };
      }
      const latest = meanwhile.at(0);
      if (latest) throw recordedMeanwhile(latest);
    }
    const units = await checkFill(tx, order, values, { today });

    const [fill] = await tx
      .insert(fills)
      .values({
        orderId,
        symbol: order.symbol,
        side: order.side,
        ...values,
      })
      .returning({ id: fills.id });
    await settleOrder(tx, order, { now });
    await leaveNote(tx, { orderId, note, now });
    await tx.insert(tradeLogEntries).values({
      teamSessionId: null,
      symbol: order.symbol,
      kind: "filled",
      orderId,
      entryKey: entryKey.fill(fill.id),
      ...fillLine(language, order, units, values),
    });
    await checkBook(tx);
    await rewriteBookLines(tx, { language, today });
    return { fillId: fill.id, symbol: order.symbol };
  });
}
