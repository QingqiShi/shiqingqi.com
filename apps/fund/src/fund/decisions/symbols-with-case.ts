import { inArray } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { investmentCases } from "./decisions-schema.ts";

/** Which of `symbols` have a case. It reads no text of a case. */
export async function symbolsWithCase(
  db: FundDb,
  symbols: readonly string[],
): Promise<Set<string>> {
  if (symbols.length === 0) return new Set();
  const rows = await db
    .selectDistinct({ symbol: investmentCases.symbol })
    .from(investmentCases)
    .where(inArray(investmentCases.symbol, [...new Set(symbols)]));
  return new Set(rows.map((row) => row.symbol));
}
