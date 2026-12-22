import type { InvestmentCase } from "../decisions/decisions-schema.ts";
import type { ValuedPosition } from "../types.ts";

/** A stock with its share of the fund at the last closes, in percent. */
export interface HeldStock {
  symbol: string;
  weightPct: number;
}

/** A stock whose case rests on a view; `weightPct` is null when the fund does not hold it. */
export interface StockOn {
  symbol: string;
  weightPct: number | null;
}

/** The stocks whose current case rests on `view` and does not pass, the largest holding first. */
export function stocksOn(
  view: string,
  cases: readonly Pick<InvestmentCase, "symbol" | "decision" | "views">[],
  positions: readonly Pick<ValuedPosition, "symbol" | "weightPct">[],
): StockOn[] {
  const weights = new Map(
    positions.map(({ symbol, weightPct }) => [symbol, weightPct]),
  );
  return cases
    .filter(
      ({ decision, views }) => decision !== "pass" && views.includes(view),
    )
    .map(({ symbol }) => ({ symbol, weightPct: weights.get(symbol) ?? null }))
    .sort((a, b) => (b.weightPct ?? -1) - (a.weightPct ?? -1));
}

/** How much of the fund `holdings` are, in percent. */
export function weightOf(holdings: readonly HeldStock[]): number {
  return holdings.reduce((sum, { weightPct }) => sum + weightPct, 0);
}

/** Those of `stocks` that the fund holds. */
export function heldOn(stocks: readonly StockOn[]): HeldStock[] {
  return stocks.flatMap(({ symbol, weightPct }) =>
    weightPct === null ? [] : [{ symbol, weightPct }],
  );
}
