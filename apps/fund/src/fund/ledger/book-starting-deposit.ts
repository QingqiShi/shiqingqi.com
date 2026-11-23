import { eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { cashEntries } from "../fund-schema.ts";
import { FX_SYMBOL, GUARDRAILS } from "../guardrails.ts";
import type { DataFailure } from "../market/data-failure.ts";
import { getBars } from "../market/get-bars.ts";
import { PlatformError } from "../platform-error.ts";
import type { CashEntry } from "../types.ts";
import { roundCents } from "./round-cents.ts";

export const DEPOSIT_KEY = "deposit";

/**
 * Puts the starting capital in, once: 20,000 GBP at the last GBPUSD close
 * before `date`, after corrections. After this the fund has only USD.
 */
export async function bookStartingDeposit(
  db: FundDb,
  date: string,
  { fetchFailure }: { fetchFailure?: DataFailure } = {},
): Promise<CashEntry> {
  const existing = (
    await db
      .select()
      .from(cashEntries)
      .where(eq(cashEntries.dedupeKey, DEPOSIT_KEY))
  ).at(0);
  if (existing) return existing;
  const rate = (await getBars(db, [FX_SYMBOL], { before: date, sessions: 1 }))
    .get(FX_SYMBOL)
    ?.at(-1);
  if (!rate) {
    throw new PlatformError(
      409,
      "no_fx_rate",
      fetchFailure
        ? `No ${FX_SYMBOL} close is stored before ${date}, so the starting deposit cannot be converted to USD, and the market data source did not give it just now (${fetchFailure.error}). Open the meeting again in a moment.`
        : `No ${FX_SYMBOL} close is stored before ${date}, so the starting deposit cannot be converted to USD: the market data source has none. Check that ${date} is a trading day, or call refresh_data with symbols ["${FX_SYMBOL}"] and open the meeting again.`,
    );
  }
  const gbpAmount = GUARDRAILS.startingCapitalGbp;
  await db
    .insert(cashEntries)
    .values({
      date,
      kind: "deposit",
      amountUsd: roundCents(gbpAmount * rate.close),
      dedupeKey: DEPOSIT_KEY,
      note: `${String(gbpAmount)} GBP at ${String(rate.close)} (${FX_SYMBOL} close of ${rate.date})`,
      gbpAmount,
      gbpUsd: rate.close,
    })
    .onConflictDoNothing({ target: cashEntries.dedupeKey });
  const [booked] = await db
    .select()
    .from(cashEntries)
    .where(eq(cashEntries.dedupeKey, DEPOSIT_KEY));
  return booked;
}
