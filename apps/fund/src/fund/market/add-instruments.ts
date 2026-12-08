import { mapLimited } from "@tuja/concurrency/map-limited";
import type { FundDb } from "#src/db/types.ts";
import { instruments } from "../fund-schema.ts";
import { dataFailure, type DataFailure } from "./data-failure.ts";
import type { MarketProvider } from "./types.ts";

const CONCURRENCY = 4;

/**
 * Gives each of `symbols`, which have no row in `instruments`, a row as a
 * stock, with the name, sector and industry that the data source gives.
 * The source decides what the fund can price: `unknown` are the symbols it
 * knows nothing of, and `failures` those whose lookup failed, which get no
 * row. Never call it inside a transaction.
 */
export async function addInstruments(
  db: FundDb,
  provider: MarketProvider,
  { symbols }: { symbols: readonly string[] },
): Promise<{ unknown: string[]; failures: DataFailure[] }> {
  const unknown: string[] = [];
  const failures: DataFailure[] = [];
  await mapLimited(symbols, CONCURRENCY, async (symbol) => {
    let profile;
    try {
      profile = await provider.profile(symbol);
    } catch (error) {
      failures.push(dataFailure(symbol, "prices", error));
      return;
    }
    if (profile === null) {
      unknown.push(symbol);
      return;
    }
    await db
      .insert(instruments)
      .values({
        symbol,
        kind: "stock",
        name: profile.name,
        sector: profile.sector,
        industry: profile.industry,
      })
      .onConflictDoNothing();
  });
  return { unknown: unknown.sort(), failures };
}
