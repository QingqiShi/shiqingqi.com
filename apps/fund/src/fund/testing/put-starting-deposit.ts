import { eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { cashEntries } from "../fund-schema.ts";
import { DEPOSIT_KEY } from "../ledger/deposit-key.ts";
import type { CashEntry } from "../types.ts";

export interface StartingDeposit {
  date: string;
  amountUsd: number;
  /** The GBP put in and the USD for one GBP, recorded with the row when given. */
  gbpAmount?: number;
  gbpUsd?: number;
}

/** A made-up starting deposit for the tests and the dev tools that play made-up days. */
export const MADE_UP_DEPOSIT = {
  amountUsd: 25_000,
  gbpAmount: 20_000,
  gbpUsd: 1.25,
} as const;

/**
 * For tests and the dev tools only: puts the fund's starting deposit into
 * `cash_entries`, as the owner puts it into a real fund once, by hand,
 * before its first session. The platform never books one. A fund that has
 * a deposit keeps it (`put` is false), and gets it back.
 */
export async function putStartingDeposit(
  db: FundDb,
  { date, amountUsd, gbpAmount, gbpUsd }: StartingDeposit,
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
    })
    .onConflictDoNothing({ target: cashEntries.dedupeKey })
    .returning({ id: cashEntries.id });
  const [deposit] = await db
    .select()
    .from(cashEntries)
    .where(eq(cashEntries.dedupeKey, DEPOSIT_KEY));
  return { deposit, put: put.length > 0 };
}
