import { and, desc, eq, gte, inArray, lt, type SQL } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { entryKey, parseEntryKey } from "../desk/entry-key.ts";
import { fills, tradeLogEntries, orders } from "../fund-schema.ts";
import { exchangeDate } from "../market/exchange-date.ts";
import { requireDay } from "../server-error.ts";
import type { ReportLanguage } from "../trade-log/say-in.ts";
import { tradeLogText } from "../trade-log/trade-log-text.ts";
import { MARKET_TIME_ZONE } from "../trading-terms.ts";
import type { TradeLogEntry } from "../types.ts";
import { loadOrderExtras, orderInUnitsNow } from "./get-orders.ts";

/** A line of the trade log; a fill's line carries the commission paid, in USD. */
export type TradeLogEntryWithFee = TradeLogEntry & { fee: number | null };

/**
 * A line for each open order whose last day has passed by `today`. The
 * order expired on that day, either unfilled or after a partial fill.
 * Nothing stores these lines: they are built when the trade log is read.
 */
async function expiredLines(
  db: FundDb,
  today: string,
  language: ReportLanguage,
  conditions: { symbol?: string; from?: string; before?: string },
  limit: number | undefined,
): Promise<TradeLogEntry[]> {
  const text = tradeLogText(language);
  const where: SQL[] = [
    eq(orders.status, "open"),
    lt(orders.validUntil, today),
  ];
  if (conditions.symbol !== undefined) {
    where.push(eq(orders.symbol, conditions.symbol));
  }
  if (conditions.from !== undefined) {
    where.push(gte(orders.validUntil, conditions.from));
  }
  if (conditions.before !== undefined) {
    where.push(lt(orders.validUntil, conditions.before));
  }
  const lapsedOrders = db
    .select()
    .from(orders)
    .where(and(...where))
    .orderBy(desc(orders.validUntil), desc(orders.createdAt), desc(orders.id));
  const lapsed = await (limit === undefined
    ? lapsedOrders
    : lapsedOrders.limit(limit));
  const extras = await loadOrderExtras(
    db,
    lapsed.map((order) => order.id),
  );
  return lapsed.map((stored) => {
    const order = orderInUnitsNow(stored, extras);
    return {
      id: `expired-${order.id}`,
      teamSessionId: null,
      date: order.validUntil,
      symbol: order.symbol,
      kind: "expired",
      summary: text.expired(order, order.filledQuantity),
      rationale: `**${text.unfilledPlan}**\n\n${order.unfilledPlan}`,
      orderId: order.id,
      entryKey: null,
      createdAt: order.createdAt,
      archived: order.archived,
    };
  });
}

/**
 * The trade log, newest first: the entries that were stored, and an expiry
 * line for each open order whose last day has passed by now. With `limit`,
 * only the newest lines.
 */
export async function getTradeLog(
  db: FundDb,
  {
    symbol,
    from,
    before,
  }: { symbol?: string; from?: string; before?: string } = {},
  {
    now = new Date(),
    language = "zh",
    limit,
  }: { now?: Date; language?: ReportLanguage; limit?: number } = {},
): Promise<TradeLogEntryWithFee[]> {
  const conditions: SQL[] = [];
  if (symbol !== undefined) conditions.push(eq(tradeLogEntries.symbol, symbol));
  if (from !== undefined) {
    conditions.push(gte(tradeLogEntries.date, requireDay(from, "from date")));
  }
  if (before !== undefined) {
    conditions.push(
      lt(tradeLogEntries.date, requireDay(before, "before date")),
    );
  }
  const stored = db
    .select()
    .from(tradeLogEntries)
    .where(and(...conditions))
    .orderBy(
      desc(tradeLogEntries.date),
      desc(tradeLogEntries.createdAt),
      desc(tradeLogEntries.id),
    );
  const written = await (limit === undefined ? stored : stored.limit(limit));
  const derived = await expiredLines(
    db,
    exchangeDate(now, MARKET_TIME_ZONE),
    language,
    { symbol, from, before },
    limit,
  );
  const entries = [...written, ...derived]
    .sort(
      (a, b) =>
        b.date.localeCompare(a.date) ||
        b.createdAt.getTime() - a.createdAt.getTime(),
    )
    .slice(0, limit);
  const fillIds = entries.flatMap((entry) => {
    const ref = entry.entryKey === null ? null : parseEntryKey(entry.entryKey);
    return ref?.kind === "fill" ? [ref.fillId] : [];
  });
  const fillRows =
    fillIds.length === 0
      ? []
      : await db
          .select({ id: fills.id, fee: fills.fee })
          .from(fills)
          .where(inArray(fills.id, fillIds));
  const feeOf = new Map(
    fillRows.map((fill) => [entryKey.fill(fill.id), fill.fee]),
  );
  return entries.map((entry) => ({
    ...entry,
    fee: entry.entryKey === null ? null : (feeOf.get(entry.entryKey) ?? null),
  }));
}
