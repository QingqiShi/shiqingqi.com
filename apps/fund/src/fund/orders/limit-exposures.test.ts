import { expect, it } from "vitest";
import type { PurchaseBook } from "./check-purchase.ts";
import { limitExposures } from "./limit-exposures.ts";

const BOOK: PurchaseBook = {
  nav: 1000,
  limitPct: 40,
  cases: new Map(),
  mainRisks: new Map([
    ["AAA", "capex"],
    ["BBB", "capex"],
    ["CCC", "rates"],
  ]),
  holdings: [
    { symbol: "AAA", quantity: 1, value: 100 },
    { symbol: "CCC", quantity: 1, value: 330 },
  ],
  openBuys: [
    { symbol: "AAA", open: 2, limitPrice: 50 },
    { symbol: "BBB", open: 1, limitPrice: 250 },
  ],
};

it("counts holdings and open buys under each risk and each stock", () => {
  const { risks, stocks } = limitExposures(BOOK);
  expect(risks.map(({ name, symbols, pct }) => [name, symbols, pct])).toEqual([
    ["capex", ["AAA", "BBB"], 45],
    ["rates", ["CCC"], 33],
  ]);
  expect(stocks.map(({ name, pct }) => [name, pct])).toEqual([
    ["CCC", 33],
    ["BBB", 25],
    ["AAA", 20],
  ]);
});

it("names the exposure that has used most of its own limit, not the largest one", () => {
  expect(limitExposures(BOOK).nearest).toMatchObject({
    kind: "stock",
    name: "CCC",
    limitPct: 40,
  });
});

it("puts the stocks without a main risk last and never names them as nearest, because no limit applies to them", () => {
  const { risks, nearest } = limitExposures({
    ...BOOK,
    limitPct: 60,
    mainRisks: new Map([["BBB", "capex"]]),
  });
  expect(risks.at(-1)).toMatchObject({ name: null, symbols: ["AAA", "CCC"] });
  expect(nearest).toMatchObject({ kind: "stock", name: "CCC" });
});
