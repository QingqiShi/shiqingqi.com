import { eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { instruments } from "../fund-schema.ts";
import { ServerError } from "../server-error.ts";
import type { Instrument } from "../types.ts";

export async function instrumentFor(
  db: FundDb,
  symbol: string,
): Promise<Instrument> {
  const instrument = (
    await db.select().from(instruments).where(eq(instruments.symbol, symbol))
  ).at(0);
  if (!instrument) {
    throw new ServerError(
      404,
      "unknown_symbol",
      `The fund has no ${symbol}: it has never held it and has never had an order for it. Use the Yahoo form of a symbol, such as BRK-B.`,
    );
  }
  return instrument;
}
