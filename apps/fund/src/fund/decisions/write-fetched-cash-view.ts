import { desc, eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { requirePm } from "../agents/require-pm.ts";
import { getBook } from "../book/get-book.ts";
import { addDays } from "../ledger/add-days.ts";
import type { MarketProvider } from "../market/types.ts";
import { ServerError, requireText } from "../server-error.ts";
import { BENCHMARK_SYMBOL } from "../trading-terms.ts";
import type { Agent } from "../types.ts";
import { canReword, type Written } from "./can-reword.ts";
import { cashViews, type CashView } from "./decisions-schema.ts";
import { readRecordPrices, type PriceOn } from "./read-record-prices.ts";
import { requireAfter } from "./require-after.ts";

interface CashViewInput {
  writer: Pick<Agent, "id" | "role">;
  view: string;
  checkOn: string;
  today: string;
}

function readCashView({ writer, view, checkOn, today }: CashViewInput) {
  requirePm(writer, "write a cash view");
  return {
    view: requireText(view, "view"),
    checkOn: requireAfter(checkOn, today, "checkOn date"),
  };
}

/**
 * The part of `write_cash_view` that fetches data, outside a transaction:
 * the benchmark's latest close. It denies a view that fails a check that
 * needs no data first.
 */
export async function fetchBenchmarkClose(
  db: FundDb,
  input: CashViewInput & { provider: MarketProvider; now: Date },
): Promise<PriceOn> {
  readCashView(input);
  const prices = await readRecordPrices(db, {
    symbols: [],
    since: null,
    provider: input.provider,
    now: input.now,
    today: input.today,
  });
  const close = prices.latest(BENCHMARK_SYMBOL);
  if (close === null) {
    throw new ServerError(
      424,
      "source_unavailable",
      "The server has no close of the S&P 500 and the market data source did not give one, so the view cannot be measured. Try again in a moment.",
    );
  }
  return close;
}

/**
 * Stores a cash view, with the cash share at the latest close and the
 * benchmark's close that `fetchBenchmarkClose` read. When the newest one has
 * the same check date and can still be reworded (`canReword`), it gets the
 * new words instead.
 */
export async function writeFetchedCashView(
  db: FundDb,
  input: CashViewInput & { teamSessionId: string | null; now: Date },
  benchmark: PriceOn,
): Promise<Written<CashView>> {
  const { view, checkOn } = readCashView(input);
  const last = (
    await db
      .select()
      .from(cashViews)
      .orderBy(desc(cashViews.writtenAt), desc(cashViews.id))
      .limit(1)
  ).at(0);
  if (last?.checkOn === checkOn && (await canReword(db, last, input))) {
    const [row] = await db
      .update(cashViews)
      .set({ view })
      .where(eq(cashViews.id, last.id))
      .returning();
    return { row, reworded: true };
  }
  const book = await getBook(db, {
    date: addDays(input.today, 1),
    asOf: input.today,
  });
  if (book.nav <= 0) {
    throw new ServerError(
      409,
      "no_fund_yet",
      "The fund has no cash and no holdings yet, so there is no cash share to keep.",
    );
  }
  const [row] = await db
    .insert(cashViews)
    .values({
      writtenAt: input.now,
      teamSessionId: input.teamSessionId,
      writtenBy: input.writer.id,
      view,
      checkOn,
      cashShareAtWriting: book.cash / book.nav,
      benchmarkCloseAtWriting: benchmark.close,
      benchmarkCloseDate: benchmark.date,
    })
    .returning();
  return { row, reworded: false };
}
