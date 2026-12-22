import { expect, it } from "vitest";
import { repeatedHoldings } from "./repeated-holdings.ts";

const view = (...symbols: string[]) => ({
  holdings: symbols.map((symbol) => ({ symbol, weightPct: 10 })),
});

it("names a holding of more than one view once, on the second of them", () => {
  expect(
    repeatedHoldings([
      view("AAA", "BBB", "CCC"),
      view("CCC"),
      view("AAA", "CCC"),
    ]),
  ).toEqual([
    null,
    { symbols: ["CCC"], views: 3 },
    { symbols: ["AAA"], views: 2 },
  ]);
});
