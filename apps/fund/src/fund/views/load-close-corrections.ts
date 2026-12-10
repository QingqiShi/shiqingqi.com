import "server-only";
import { and, desc, eq, inArray } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { closeCorrections, dailyBars, instruments } from "../fund-schema.ts";
import { storedPriceStarts } from "../market/book-symbols.ts";

export interface CorrectableSymbol {
  symbol: string;
  name: string;
  /** The first date whose close is stored. */
  since: string;
}

export interface CloseCorrectionItem {
  id: string;
  symbol: string;
  date: string;
  close: number;
  /** The cached close that the correction replaces. Null when the cache has no close for that date. */
  raw: number | null;
  note: string;
}

export interface CloseCorrections {
  symbols: CorrectableSymbol[];
  items: CloseCorrectionItem[];
}

/** The symbols whose closes the user can correct, and the corrections now in effect, newest first. */
export async function loadCloseCorrections(
  db: FundDb,
): Promise<CloseCorrections> {
  const starts = await storedPriceStarts(db);
  const names = new Map(
    starts.size === 0
      ? []
      : (
          await db
            .select({ symbol: instruments.symbol, name: instruments.name })
            .from(instruments)
            .where(inArray(instruments.symbol, [...starts.keys()]))
        ).map((row) => [row.symbol, row.name]),
  );
  const rows = await db
    .select({
      id: closeCorrections.id,
      symbol: closeCorrections.symbol,
      date: closeCorrections.date,
      close: closeCorrections.close,
      raw: dailyBars.close,
      note: closeCorrections.note,
    })
    .from(closeCorrections)
    .leftJoin(
      dailyBars,
      and(
        eq(dailyBars.symbol, closeCorrections.symbol),
        eq(dailyBars.date, closeCorrections.date),
      ),
    )
    .orderBy(desc(closeCorrections.createdAt));
  return {
    symbols: [...starts]
      .map(([symbol, since]) => ({
        symbol,
        name: names.get(symbol) ?? symbol,
        since,
      }))
      .sort((a, b) => a.symbol.localeCompare(b.symbol)),
    items: rows,
  };
}
