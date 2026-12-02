import { count, desc } from "drizzle-orm";
import "server-only";
import type { FundDb } from "#src/db/types.ts";
import { parseEntryKey } from "../desk/entry-key.ts";
import { meetings, orders } from "../fund-schema.ts";
import { reportLanguageFromEnv } from "../journal/say-in.ts";
import { getInstruments } from "../market/get-instruments.ts";
import { getTradeLog } from "../trading/get-trade-log.ts";
import type { JournalEntry, Meeting } from "../types.ts";
import { loadBookEdits, type EntryEdit } from "./load-book-edits.ts";
import { loadFillEdits, loadLateFills } from "./load-fill-edits.ts";
import { marketToday } from "./market-today.ts";

export interface MeetingListItem extends Pick<
  Meeting,
  "id" | "date" | "status" | "minutes" | "openedAt"
> {
  orders: number;
}

export type TradeLogItem = Pick<
  JournalEntry,
  "id" | "date" | "kind" | "symbol" | "summary" | "rationale" | "meetingId"
> & {
  /** How the owner changes what the line says; null when it is not the owner's to change. */
  edit: EntryEdit | null;
};

export interface JournalView {
  /** Newest first. */
  meetings: MeetingListItem[];
  /** Newest first. */
  tradeLog: TradeLogItem[];
}

/** The sessions and the trade log, for the Journal tab. */
export async function loadJournal(db: FundDb): Promise<JournalView> {
  const now = new Date();
  const today = marketToday(now);
  const [meetingRows, orderCounts, log, instruments] = await Promise.all([
    db
      .select({
        id: meetings.id,
        date: meetings.date,
        status: meetings.status,
        minutes: meetings.minutes,
        openedAt: meetings.openedAt,
      })
      .from(meetings)
      .orderBy(desc(meetings.openedAt), desc(meetings.id)),
    db
      .select({ meetingId: orders.meetingId, n: count() })
      .from(orders)
      .groupBy(orders.meetingId),
    getTradeLog(
      db,
      {},
      {
        now,
        language: reportLanguageFromEnv(process.env.FUND_REPORT_LANGUAGE),
      },
    ),
    getInstruments(db),
  ]);
  // The log is newest first: the first answer of an order that it meets
  // is the order's last one, which a fill can take the place of.
  const lastAnswer = new Map<string, string>();
  for (const entry of log) {
    if (
      entry.orderId !== null &&
      (entry.kind === "not_filled" || entry.kind === "expired") &&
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
  const ordersOf = new Map(orderCounts.map((row) => [row.meetingId, row.n]));
  return {
    meetings: meetingRows.map((meeting) => ({
      ...meeting,
      orders: ordersOf.get(meeting.id) ?? 0,
    })),
    tradeLog: log.map((entry) => ({
      id: entry.id,
      date: entry.date,
      kind: entry.kind,
      symbol: entry.symbol,
      summary: entry.summary,
      rationale: entry.rationale,
      meetingId: entry.meetingId,
      edit: editOf(entry),
    })),
  };
}
