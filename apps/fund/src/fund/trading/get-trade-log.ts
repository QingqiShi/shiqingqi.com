import { and, desc, eq, gte, inArray, lt, type SQL } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { entryKey, parseEntryKey } from "../desk/entry-key.ts";
import { fills, journalEntries } from "../fund-schema.ts";
import { requireDay } from "../platform-error.ts";
import type { JournalEntry } from "../types.ts";

/** A line of the trade log; a fill's line carries the commission paid, in USD. */
export type TradeLogEntry = JournalEntry & { fee: number | null };

/** The trade log, newest first. */
export async function getTradeLog(
  db: FundDb,
  {
    symbol,
    from,
    before,
  }: { symbol?: string; from?: string; before?: string } = {},
): Promise<TradeLogEntry[]> {
  const conditions: SQL[] = [];
  if (symbol !== undefined) conditions.push(eq(journalEntries.symbol, symbol));
  if (from !== undefined) {
    conditions.push(gte(journalEntries.date, requireDay(from, "from date")));
  }
  if (before !== undefined) {
    conditions.push(lt(journalEntries.date, requireDay(before, "before date")));
  }
  const entries = await db
    .select()
    .from(journalEntries)
    .where(and(...conditions))
    .orderBy(desc(journalEntries.date), desc(journalEntries.createdAt));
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
