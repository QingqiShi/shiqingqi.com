import type { HeldStock } from "../views/stocks-on.ts";

export interface RepeatedHoldings {
  symbols: string[];
  /** The most views that one of them is on. */
  views: number;
}

/**
 * The holdings that count in the weight of more than one view, by view, each
 * named once: on the second view that it is on. Null for a view that has none
 * to name.
 */
export function repeatedHoldings(
  views: readonly { holdings: readonly HeldStock[] }[],
): (RepeatedHoldings | null)[] {
  const countOf = new Map<string, number>();
  const secondOn = views.map(({ holdings }) =>
    holdings.flatMap(({ symbol }) => {
      const count = (countOf.get(symbol) ?? 0) + 1;
      countOf.set(symbol, count);
      return count === 2 ? [symbol] : [];
    }),
  );
  return secondOn.map((symbols) =>
    symbols.length === 0
      ? null
      : {
          symbols,
          views: Math.max(...symbols.map((symbol) => countOf.get(symbol) ?? 0)),
        },
  );
}
