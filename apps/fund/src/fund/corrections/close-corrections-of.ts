import { and, gte, inArray, lt, type SQL } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { closeCorrections } from "../fund-schema.ts";

export interface CloseCorrection {
  id: string;
  close: number;
  note: string;
}

export function closeKey(symbol: string, date: string): string {
  return `${symbol}|${date}`;
}

/** The user's corrections of the closes of `symbols` in the range, keyed by `closeKey`. */
export async function closeCorrectionsOf(
  db: FundDb,
  symbols: readonly string[],
  { from, before }: { from?: string; before: string },
): Promise<ReadonlyMap<string, CloseCorrection>> {
  if (symbols.length === 0) return new Map();
  const conditions: SQL[] = [
    inArray(closeCorrections.symbol, symbols),
    lt(closeCorrections.date, before),
  ];
  if (from !== undefined) conditions.push(gte(closeCorrections.date, from));
  const rows = await db
    .select()
    .from(closeCorrections)
    .where(and(...conditions));
  return new Map(
    rows.map((row) => [
      closeKey(row.symbol, row.date),
      { id: row.id, close: row.close, note: row.note },
    ]),
  );
}
