import { and, asc, eq, inArray } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { instruments } from "../fund-schema.ts";
import type { Instrument } from "../types.ts";

/** The instruments ordered by symbol: all of them, or only those of one `kind` or with one of the given `symbols`. Inactive stocks are included, because the fund may still hold one. */
export async function getInstruments(
  db: FundDb,
  {
    kind,
    symbols,
  }: { kind?: Instrument["kind"]; symbols?: readonly string[] } = {},
): Promise<Instrument[]> {
  if (symbols?.length === 0) return [];
  return db
    .select()
    .from(instruments)
    .where(
      and(
        kind ? eq(instruments.kind, kind) : undefined,
        symbols ? inArray(instruments.symbol, [...symbols]) : undefined,
      ),
    )
    .orderBy(asc(instruments.symbol));
}
