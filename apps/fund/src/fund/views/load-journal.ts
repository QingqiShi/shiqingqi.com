import { count, desc, eq } from "drizzle-orm";
import "server-only";
import type { FundDb } from "#src/db/types.ts";
import { parseEntryKey } from "../desk/entry-key.ts";
import { teamSessions, orderNotes, orders } from "../fund-schema.ts";
import { getInstruments } from "../market/get-instruments.ts";
import { reportLanguageFromEnv } from "../trade-log/say-in.ts";
import { tradeLogText } from "../trade-log/trade-log-text.ts";
import { getTradeLog } from "../trading/get-trade-log.ts";
import type { TradeLogEntry, TeamSession, Order } from "../types.ts";
import { loadBookEdits, type EntryEdit } from "./load-book-edits.ts";
import { loadFillEdits, loadLateFills } from "./load-fill-edits.ts";
import { marketToday } from "./market-today.ts";

export interface TeamSessionListItem extends Pick<
  TeamSession,
  "id" | "date" | "status" | "minutes" | "openedAt"
> {
  orders: number;
}

export type TradeLogItem = Pick<
  TradeLogEntry,
  "id" | "date" | "symbol" | "summary" | "rationale" | "teamSessionId"
> & {
  /** A kind of the trade log, or `note`: a note the user left on an order. */
  kind: TradeLogEntry["kind"] | "note";
  /** The edit form for changing the line. Null when the user cannot change it. */
  edit: EntryEdit | null;
};

/** One line, in the report language, that describes the order that a note is on. */
function orderLine(
  order: Pick<Order, "side" | "symbol" | "quantity" | "limitPrice">,
): string {
  return tradeLogText(
    reportLanguageFromEnv(process.env.FUND_REPORT_LANGUAGE),
  ).placedShort(order);
}

export interface JournalView {
  /** Newest first. */
  teamSessions: TeamSessionListItem[];
  /** Newest first. */
  tradeLog: TradeLogItem[];
}

/** The team sessions, and the trade log with the user's notes on orders, for the Journal tab. */
export async function loadJournal(db: FundDb): Promise<JournalView> {
  const now = new Date();
  const today = marketToday(now);
  const [teamSessionRows, orderCounts, log, instruments, notes] =
    await Promise.all([
      db
        .select({
          id: teamSessions.id,
          date: teamSessions.date,
          status: teamSessions.status,
          minutes: teamSessions.minutes,
          openedAt: teamSessions.openedAt,
        })
        .from(teamSessions)
        .orderBy(desc(teamSessions.openedAt), desc(teamSessions.id)),
      db
        .select({ teamSessionId: orders.teamSessionId, n: count() })
        .from(orders)
        .groupBy(orders.teamSessionId),
      getTradeLog(
        db,
        {},
        {
          now,
          language: reportLanguageFromEnv(process.env.FUND_REPORT_LANGUAGE),
        },
      ),
      getInstruments(db),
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
        .innerJoin(orders, eq(orders.id, orderNotes.orderId)),
    ]);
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
  const [fillEdits, lateFills, bookEdits] = await Promise.all([
    loadFillEdits(db, { today, instruments }),
    loadLateFills(db, { today, orderIds: [...lastAnswer.keys()], instruments }),
    loadBookEdits(db, { today, instruments }),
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
  const ordersOf = new Map(
    orderCounts.map((row) => [row.teamSessionId, row.n]),
  );
  const lines = [
    ...log.map((entry) => ({
      at: entry.createdAt,
      item: {
        id: entry.id,
        date: entry.date,
        kind: entry.kind,
        symbol: entry.symbol,
        summary: entry.summary,
        rationale: entry.rationale,
        teamSessionId: entry.teamSessionId,
        edit: editOf(entry),
      } satisfies TradeLogItem,
    })),
    ...notes.map((note) => ({
      at: note.createdAt,
      item: {
        id: `note-${note.id}`,
        date: marketToday(note.createdAt),
        kind: "note",
        symbol: note.symbol,
        summary: note.body,
        rationale: orderLine(note),
        teamSessionId: null,
        edit: null,
      } satisfies TradeLogItem,
    })),
  ].sort(
    (a, b) =>
      b.item.date.localeCompare(a.item.date) || b.at.getTime() - a.at.getTime(),
  );
  return {
    teamSessions: teamSessionRows.map((teamSession) => ({
      ...teamSession,
      orders: ordersOf.get(teamSession.id) ?? 0,
    })),
    tradeLog: lines.map((line) => line.item),
  };
}
