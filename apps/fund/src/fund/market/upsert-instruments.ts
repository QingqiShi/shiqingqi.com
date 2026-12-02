import { sql } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { instruments } from "../fund-schema.ts";
import { BENCHMARK_SYMBOL, FX_SYMBOL } from "../guardrails.ts";
import type { Instrument } from "../types.ts";

const NON_STOCKS: Instrument[] = [
  {
    symbol: BENCHMARK_SYMBOL,
    kind: "benchmark",
    name: "S&P 500",
    sector: null,
    industry: null,
  },
  {
    symbol: FX_SYMBOL,
    kind: "fx",
    name: "GBP/USD",
    sector: null,
    industry: null,
  },
];

/**
 * Writes the benchmark and the GBPUSD rate to `instruments`. A stock gets
 * its row when its prices are first fetched (`addInstruments`).
 */
export async function upsertInstruments(db: FundDb): Promise<void> {
  await db
    .insert(instruments)
    .values(NON_STOCKS)
    .onConflictDoUpdate({
      target: instruments.symbol,
      set: { kind: sql`excluded.kind`, name: sql`excluded.name` },
    });
}
