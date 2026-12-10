import { sql } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { dailyBars } from "../fund-schema.ts";
import { liveClose } from "./live-close.ts";
import type { LiveQuote } from "./types.ts";

/**
 * Writes what each quote gives today's row (`liveClose`), of a symbol whose
 * prices the database stores (`stored`, from `storedPriceStarts`): a
 * provisional close before the regular session ends, the final one after. It
 * replaces a provisional row, never a final one. Returns how many rows it
 * changed, and how many of them it made final.
 */
export async function writeLiveCloses(
  db: FundDb,
  {
    quotes,
    now,
    stored,
  }: {
    quotes: readonly LiveQuote[];
    now: Date;
    stored: ReadonlyMap<string, string>;
  },
): Promise<{ changed: number; final: number }> {
  const rows = quotes.flatMap((quote) => {
    const live = liveClose(quote, now);
    const from = stored.get(quote.symbol);
    return live === null || from === undefined || live.date < from
      ? []
      : [{ symbol: quote.symbol, ...live }];
  });
  if (rows.length === 0) return { changed: 0, final: 0 };
  const written = await db
    .insert(dailyBars)
    .values(rows)
    .onConflictDoUpdate({
      target: [dailyBars.symbol, dailyBars.date],
      set: {
        close: sql`excluded.close`,
        provisional: sql`excluded.provisional`,
      },
      setWhere: sql`${dailyBars.provisional} and (${dailyBars.close} <> excluded.close or not excluded.provisional)`,
    })
    .returning({ provisional: dailyBars.provisional });
  return {
    changed: written.length,
    final: written.filter((row) => !row.provisional).length,
  };
}
