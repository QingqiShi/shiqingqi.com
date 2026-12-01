import { runTransaction } from "@tuja/server-db/run-transaction";
import { and, eq, notInArray, sql } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { instruments, universeUpdates } from "../fund-schema.ts";
import { BENCHMARK_SYMBOL, FX_SYMBOL } from "../guardrails.ts";
import type { Instrument } from "../types.ts";
import { lockUniverse } from "./lock-universe.ts";
import { UNIVERSE } from "./universe.ts";

const NON_STOCKS: Instrument[] = [
  {
    symbol: BENCHMARK_SYMBOL,
    kind: "benchmark",
    name: "S&P 500",
    sector: null,
    industry: null,
    active: true,
  },
  {
    symbol: FX_SYMBOL,
    kind: "fx",
    name: "GBP/USD",
    sector: null,
    industry: null,
    active: true,
  },
];

/**
 * Writes the benchmark and the GBPUSD rate to `instruments`, and the
 * starting list of the universe while no update from SPY's holdings file
 * has been accepted. After one has, the stocks are left as the updates
 * made them. A stock that left the universe stays, as inactive, for its
 * history.
 */
export async function upsertInstruments(db: FundDb): Promise<void> {
  await runTransaction(db, async (tx) => {
    await lockUniverse(tx);
    await tx
      .insert(instruments)
      .values(NON_STOCKS)
      .onConflictDoUpdate({
        target: instruments.symbol,
        set: {
          kind: sql`excluded.kind`,
          name: sql`excluded.name`,
          active: true,
        },
      });
    const accepted = await tx
      .select({ id: universeUpdates.id })
      .from(universeUpdates)
      .where(eq(universeUpdates.outcome, "accepted"))
      .limit(1);
    if (accepted.length > 0) return;
    await tx
      .insert(instruments)
      .values(
        UNIVERSE.map((entry): Instrument => ({
          ...entry,
          kind: "stock",
          active: true,
        })),
      )
      .onConflictDoUpdate({
        target: instruments.symbol,
        set: {
          kind: sql`excluded.kind`,
          name: sql`excluded.name`,
          sector: sql`coalesce(excluded.sector, ${instruments.sector})`,
          industry: sql`coalesce(excluded.industry, ${instruments.industry})`,
          active: true,
        },
      });
    await tx
      .update(instruments)
      .set({ active: false })
      .where(
        and(
          eq(instruments.kind, "stock"),
          notInArray(
            instruments.symbol,
            UNIVERSE.map((entry) => entry.symbol),
          ),
        ),
      );
  });
}
