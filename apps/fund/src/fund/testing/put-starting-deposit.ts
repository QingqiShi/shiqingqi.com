import { eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { cashEntries } from "../fund-schema.ts";
import { DEPOSIT_KEY } from "../ledger/deposit-key.ts";
import type { BenchmarkQuote } from "../market/benchmark-quote.ts";
import type { CashEntry } from "../types.ts";

export interface StartingDeposit {
  date: string;
  amountUsd: number;
  /** The amount in GBP that was put in, and the USD for one GBP. The row records them when they are given. */
  gbpAmount?: number;
  gbpUsd?: number;
  /** The benchmark's price at the moment of the deposit (`benchmarkQuote`). The deposit's benchmark shares are its amount divided by this price. */
  benchmark: BenchmarkQuote;
}

/** A made-up starting deposit for the tests and the dev tools that play made-up days. */
export const MADE_UP_DEPOSIT = {
  amountUsd: 25_000,
  gbpAmount: 20_000,
  gbpUsd: 1.25,
} as const;

/**
 * For tests and the dev tools only. Inserts the fund's starting deposit into
 * `cash_entries`, together with the benchmark shares that it buys. This
 * imitates the user, who puts the starting deposit into a real fund by hand,
 * once, before its first session. The server never books one. When the fund
 * already has a deposit, it is kept, `put` is false, and the existing
 * deposit is returned.
 */
export async function putStartingDeposit(
  db: FundDb,
  { date, amountUsd, gbpAmount, gbpUsd, benchmark }: StartingDeposit,
): Promise<{ deposit: CashEntry; put: boolean }> {
  const put = await db
    .insert(cashEntries)
    .values({
      date,
      kind: "deposit",
      amountUsd,
      dedupeKey: DEPOSIT_KEY,
      note:
        gbpAmount === undefined || gbpUsd === undefined
          ? null
          : `${String(gbpAmount)} GBP at ${String(gbpUsd)}`,
      gbpAmount: gbpAmount ?? null,
      gbpUsd: gbpUsd ?? null,
      benchmarkShares: amountUsd / benchmark.price,
      benchmarkPrice: benchmark.price,
      benchmarkPricedAt: benchmark.pricedAt,
    })
    .onConflictDoNothing({ target: cashEntries.dedupeKey })
    .returning({ id: cashEntries.id });
  const [deposit] = await db
    .select()
    .from(cashEntries)
    .where(eq(cashEntries.dedupeKey, DEPOSIT_KEY));
  return { deposit, put: put.length > 0 };
}
