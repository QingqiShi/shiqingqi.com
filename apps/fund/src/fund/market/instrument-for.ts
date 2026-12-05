import { eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { instruments } from "../fund-schema.ts";
import { PlatformError } from "../platform-error.ts";
import type { Instrument } from "../types.ts";

export async function instrumentFor(
  db: FundDb,
  symbol: string,
): Promise<Instrument> {
  const instrument = (
    await db.select().from(instruments).where(eq(instruments.symbol, symbol))
  ).at(0);
  if (!instrument) {
    throw new PlatformError(
      404,
      "unknown_symbol",
      `The fund has no ${symbol}: it has never held it or had an order of it. Use the Yahoo form of a symbol, such as BRK-B.`,
    );
  }
  return instrument;
}
