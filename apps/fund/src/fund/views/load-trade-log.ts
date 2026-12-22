import { desc, eq, inArray } from "drizzle-orm";
import "server-only";
import type { FundDb } from "#src/db/types.ts";
import { parseEntryKey } from "../desk/entry-key.ts";
import { orderNotes, orders } from "../fund-schema.ts";
import { getInstruments } from "../market/get-instruments.ts";
import { reportLanguageFromEnv } from "../trade-log/say-in.ts";
import { tradeLogText } from "../trade-log/trade-log-text.ts";
import { getTradeLog } from "../trading/get-trade-log.ts";
import type { Order, TradeLogEntry } from "../types.ts";
import { loadBookEdits, type EntryEdit } from "./load-book-edits.ts";
import { loadFillEdits, loadLateFills } from "./load-fill-edits.ts";
import { marketToday } from "./market-today.ts";

/** What a line is about, for the row that names it. */
export type TradeLogSubject =
  | {
      kind: "order" | "fill";
      side: Order["side"];
      quantity: number;
      /** The limit price of an order, or the price that a fill got. */
      price: number;
    }
  | { kind: "dividend"; net: number }
  | { kind: "split"; numerator: number; denominator: number }
  | { kind: "spinOff"; newSymbol: string; shares: number }
  | { kind: "correction" };

export type TradeLogItem = Pick<
  TradeLogEntry,
  "id" | "date" | "symbol" | "summary" | "rationale"
> & {
  /** A kind of the trade log, or `note`: a note the user left on an order. */
  kind: TradeLogEntry["kind"] | "note";
  /** Null for a note, and for a line whose record is gone. The row then shows the summary. */
  subject: TradeLogSubject | null;
  /** The edit form for changing the line. Null when the user cannot change it. */
  edit: EntryEdit | null;
};

type OrderFacts = Pick<Order, "side" | "symbol" | "quantity" | "limitPrice">;

/** One line, in the report language, that describes the order that a note is on. */
function orderLine(order: OrderFacts): string {
  return tradeLogText(
    reportLanguageFromEnv(process.env.FUND_REPORT_LANGUAGE),
  ).placedShort(order);
}

async function loadOrderFacts(
  db: FundDb,
  ids: readonly string[],
): Promise<Map<string, OrderFacts>> {
  if (ids.length === 0) return new Map();
  const rows = await db
    .select({
      id: orders.id,
      side: orders.side,
      symbol: orders.symbol,
      quantity: orders.quantity,
      limitPrice: orders.limitPrice,
    })
    .from(orders)
    .where(inArray(orders.id, [...new Set(ids)]));
  return new Map(rows.map((row) => [row.id, row]));
}

function subjectOf(
  kind: TradeLogEntry["kind"],
  order: OrderFacts | undefined,
  edit: EntryEdit | null,
): TradeLogSubject | null {
  if (kind === "correction") return { kind };
  switch (edit?.kind) {
    case "fill": {
      const { side, prefill } = edit.fill.order;
      return {
        kind: "fill",
        side,
        quantity: prefill.quantity,
        price: prefill.price,
      };
    }
    case "dividend":
      return {
        kind: "dividend",
        net: edit.dividend.gross - edit.dividend.tax,
      };
    case "split":
    case "ownSplit": {
      const { numerator, denominator } = edit.split;
      return { kind: "split", numerator, denominator };
    }
    case "spinOff": {
      const { newSymbol, shares } = edit.spinOff;
      return { kind: "spinOff", newSymbol, shares };
    }
    case "lateFill":
    case undefined: {
      // The text of an expiry counts in the share units of today, as this form does.
      const facts = kind === "expired" && edit != null ? edit.order : order;
      return facts === undefined || kind === "filled"
        ? null
        : {
            kind: "order",
            side: facts.side,
            quantity: facts.quantity,
            price: facts.limitPrice,
          };
    }
  }
}

/**
 * The newest `limit` lines of the trade log with the user's notes on orders,
 * newest first: of the whole fund, or only of the stock `symbol`. `hasMore`
 * says whether older lines are left.
 */
export async function loadTradeLog(
  db: FundDb,
  { symbol, limit }: { symbol?: string; limit: number },
): Promise<{ entries: TradeLogItem[]; hasMore: boolean }> {
  const now = new Date();
  const today = marketToday(now);
  const [written, notes] = await Promise.all([
    getTradeLog(
      db,
      { symbol },
      {
        now,
        language: reportLanguageFromEnv(process.env.FUND_REPORT_LANGUAGE),
        limit: limit + 1,
      },
    ),
    db
      .select({
        id: orderNotes.id,
        body: orderNotes.body,
        createdAt: orderNotes.createdAt,
        symbol: orders.symbol,
        side: orders.side,
        quantity: orders.quantity,
        limitPrice: orders.limitPrice,
      })
      .from(orderNotes)
      .innerJoin(orders, eq(orders.id, orderNotes.orderId))
      .where(symbol === undefined ? undefined : eq(orders.symbol, symbol))
      .orderBy(desc(orderNotes.createdAt), desc(orderNotes.id))
      .limit(limit + 1),
  ]);
  const newest = [
    ...written.map((entry) => ({
      date: entry.date,
      at: entry.createdAt,
      entry,
      note: null,
    })),
    ...notes.map((note) => ({
      date: marketToday(note.createdAt),
      at: note.createdAt,
      entry: null,
      note,
    })),
  ].sort(
    (a, b) => b.date.localeCompare(a.date) || b.at.getTime() - a.at.getTime(),
  );
  const shown = newest.slice(0, limit);
  const log = shown.flatMap(({ entry }) => (entry === null ? [] : [entry]));
  // The user records a late fill from an order's latest line that says it expired or was cancelled.
  const lastAnswer = new Map<string, string>();
  for (const entry of log) {
    if (
      entry.orderId !== null &&
      (entry.kind === "expired" || entry.kind === "cancel_order") &&
      !lastAnswer.has(entry.orderId)
    ) {
      lastAnswer.set(entry.orderId, entry.id);
    }
  }
  const refs = log.flatMap(({ entryKey }) => {
    const ref = entryKey === null ? null : parseEntryKey(entryKey);
    return ref === null ? [] : [ref];
  });
  const instruments = await getInstruments(db);
  const [orderOf, fillEdits, lateFills, bookEdits] = await Promise.all([
    loadOrderFacts(
      db,
      log.flatMap(({ kind, orderId }) =>
        orderId === null || kind === "filled" ? [] : [orderId],
      ),
    ),
    loadFillEdits(db, {
      today,
      fillIds: refs.flatMap((ref) => (ref.kind === "fill" ? [ref.fillId] : [])),
      instruments,
    }),
    loadLateFills(db, { today, orderIds: [...lastAnswer.keys()], instruments }),
    loadBookEdits(db, { today, refs, instruments }),
  ]);
  const editOf = (entry: (typeof log)[number]): EntryEdit | null => {
    if (entry.orderId !== null && lastAnswer.get(entry.orderId) === entry.id) {
      const order = lateFills.get(entry.orderId);
      return order ? { kind: "lateFill", order } : null;
    }
    if (entry.entryKey === null) return null;
    const ref = parseEntryKey(entry.entryKey);
    if (ref?.kind === "fill") {
      const fill = fillEdits.get(ref.fillId);
      return fill ? { kind: "fill", fill } : null;
    }
    return bookEdits.get(entry.entryKey) ?? null;
  };
  const entries = shown.map(({ date, entry, note }): TradeLogItem => {
    if (entry === null) {
      return {
        id: `note-${note.id}`,
        date,
        kind: "note",
        symbol: note.symbol,
        summary: note.body,
        rationale: orderLine(note),
        subject: null,
        edit: null,
      };
    }
    const edit = editOf(entry);
    return {
      id: entry.id,
      date,
      kind: entry.kind,
      symbol: entry.symbol,
      summary: entry.summary,
      rationale: entry.rationale,
      subject: subjectOf(
        entry.kind,
        entry.orderId === null ? undefined : orderOf.get(entry.orderId),
        edit,
      ),
      edit,
    };
  });
  return { entries, hasMore: newest.length > limit };
}
