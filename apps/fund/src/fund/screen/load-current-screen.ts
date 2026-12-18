import { desc } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { getBook } from "../book/get-book.ts";
import {
  investmentCases,
  screenCriteria,
} from "../decisions/decisions-schema.ts";
import { addDays } from "../ledger/add-days.ts";
import type { MarketProvider } from "../market/types.ts";
import {
  loadSessionScreen,
  type SessionScreen,
} from "./load-session-screen.ts";

/**
 * Runs the fund's screen now with the portfolio manager's current
 * conditions, for `get_screen`. Each stock comes with whether the fund
 * holds it and what its current case says.
 */
export async function loadCurrentScreen(
  db: FundDb,
  { provider, today }: { provider: MarketProvider; today: string },
): Promise<SessionScreen> {
  const current = (
    await db
      .select()
      .from(screenCriteria)
      .orderBy(desc(screenCriteria.writtenAt), desc(screenCriteria.id))
      .limit(1)
  ).at(0);
  if (current === undefined) return { criteria: null, lists: null };
  const [book, cases] = await Promise.all([
    getBook(db, { date: addDays(today, 1), asOf: today }),
    db
      .selectDistinctOn([investmentCases.symbol], {
        symbol: investmentCases.symbol,
        decision: investmentCases.decision,
      })
      .from(investmentCases)
      .orderBy(investmentCases.symbol, desc(investmentCases.version)),
  ]);
  return loadSessionScreen(provider, {
    criteria: current,
    held: new Set(book.positions.map((position) => position.symbol)),
    cases: new Map(cases.map(({ symbol, decision }) => [symbol, { decision }])),
  });
}
