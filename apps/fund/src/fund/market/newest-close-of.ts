import type { MarketClosesBySymbol } from "./get-closes.ts";

/** The date of the newest close in `closes`; null when there is none. */
export function newestCloseOf(closes: MarketClosesBySymbol): string | null {
  return (
    [...closes.values()]
      .flatMap((ofSymbol) => ofSymbol.at(-1)?.date ?? [])
      .toSorted()
      .at(-1) ?? null
  );
}
