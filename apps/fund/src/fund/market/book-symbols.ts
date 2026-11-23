import { eq, inArray, min } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import {
  cashEntries,
  fills,
  meetings,
  orders,
  spinOffs,
} from "../fund-schema.ts";
import { BENCHMARK_SYMBOL, FX_SYMBOL } from "../guardrails.ts";
import { DEPOSIT_KEY } from "../ledger/book-starting-deposit.ts";

export interface BookSymbol {
  symbol: string;
  /** The first date the book needs the symbol on. */
  since: string;
}

/**
 * The symbols whose prices the book reads: every stock it has held (a
 * stock sold out can still owe a dividend), the parents and the new
 * companies of its spin-offs, every stock of a proposed or open order, the
 * benchmark, and the GBPUSD rate until the starting deposit is booked.
 * `firstMeeting` is the date of the first meeting when none is stored yet.
 */
export async function bookSymbols(
  db: FundDb,
  { firstMeeting }: { firstMeeting: string },
): Promise<BookSymbol[]> {
  const since = new Map<string, string>();
  const need = (symbol: string, date: string) => {
    const seen = since.get(symbol);
    if (seen === undefined || date < seen) since.set(symbol, date);
  };
  for (const row of await db
    .select({ symbol: fills.symbol, date: min(fills.filledOn) })
    .from(fills)
    .groupBy(fills.symbol)) {
    if (row.date !== null) need(row.symbol, row.date);
  }
  for (const row of await db.select().from(spinOffs)) {
    need(row.parentSymbol, row.date);
    need(row.newSymbol, row.date);
  }
  for (const row of await db
    .select({ symbol: orders.symbol, date: min(orders.placedFor) })
    .from(orders)
    .where(inArray(orders.status, ["proposed", "open"]))
    .groupBy(orders.symbol)) {
    if (row.date !== null) need(row.symbol, row.date);
  }
  const started =
    (await db.select({ date: min(meetings.date) }).from(meetings)).at(0)
      ?.date ?? firstMeeting;
  need(BENCHMARK_SYMBOL, started);
  const deposit = await db
    .select({ id: cashEntries.id })
    .from(cashEntries)
    .where(eq(cashEntries.dedupeKey, DEPOSIT_KEY));
  if (deposit.length === 0) need(FX_SYMBOL, started);
  return [...since]
    .map(([symbol, date]) => ({ symbol, since: date }))
    .sort((a, b) => a.symbol.localeCompare(b.symbol));
}
