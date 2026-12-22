import { and, desc, eq, isNull } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { requirePm } from "../agents/require-pm.ts";
import { ServerError, requireText } from "../server-error.ts";
import type { Agent } from "../types.ts";
import { investmentCases, type InvestmentCase } from "./decisions-schema.ts";
import { readConclusion } from "./read-conclusion.ts";

/**
 * Sets the conclusion of a stock's current case that has none, because it
 * was written before cases had one. It writes no new version, because a new
 * version would restart the price that the stock is tracked from. A
 * conclusion is set once: a second one is denied.
 */
export async function addConclusion(
  db: FundDb,
  {
    writer,
    symbol,
    conclusion,
  }: {
    writer: Pick<Agent, "id" | "role">;
    symbol: string;
    conclusion: string;
  },
): Promise<InvestmentCase> {
  requirePm(writer, "write the conclusion of a case");
  const stock = requireText(symbol, "symbol").toUpperCase();
  const text = readConclusion(conclusion);
  const current = (
    await db
      .select({ id: investmentCases.id, version: investmentCases.version })
      .from(investmentCases)
      .where(eq(investmentCases.symbol, stock))
      .orderBy(desc(investmentCases.version))
      .limit(1)
  ).at(0);
  if (current === undefined) {
    throw new ServerError(404, "no_case", `There is no case on ${stock}.`);
  }
  const concluded = (
    await db
      .update(investmentCases)
      .set({ conclusion: text })
      .where(
        and(
          eq(investmentCases.id, current.id),
          isNull(investmentCases.conclusion),
        ),
      )
      .returning()
  ).at(0);
  if (concluded === undefined) {
    throw new ServerError(
      409,
      "already_concluded",
      `Version ${String(current.version)} of the ${stock} case already has a conclusion, and a conclusion is set once. A new version of the case brings its own.`,
    );
  }
  return concluded;
}
