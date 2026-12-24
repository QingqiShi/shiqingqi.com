import { describe, expect, it } from "vitest";
import { averageCostToday } from "../ledger/average-cost.ts";
import { expectedReturn } from "./expected-return.ts";

const by = "2027-12-31";
const aCase = {
  symbol: "ACME",
  priceAtWriting: 80,
  priceDate: "2026-06-01",
  scenarios: {
    downside: { price: 60, by },
    base: { price: 90, by },
    upside: { price: 120, by },
  },
};
const split = {
  symbol: "ACME",
  date: "2026-08-03",
  numerator: 2,
  denominator: 1,
};
const position = {
  symbol: "ACME",
  quantity: 4,
  lots: [
    { quantity: 1, costPerShare: 70 },
    { quantity: 3, costPerShare: 110 },
  ],
};

describe("expectedReturn", () => {
  it("measures the upside price from the price at writing of a stock that the fund does not hold", () => {
    const none = averageCostToday(
      { positions: [], unconfirmedSplits: [] },
      "ACME",
    );
    expect(
      expectedReturn(aCase, {
        averageCost: none,
        splits: [split],
        today: "2026-12-10",
      }),
    ).toEqual({ pct: 50, by, from: "priceAtWriting" });
  });

  it("measures it from the average cost of a holding", () => {
    const averageCost = averageCostToday(
      { positions: [position], unconfirmedSplits: [] },
      "ACME",
    );
    expect(
      expectedReturn(aCase, { averageCost, splits: [], today: "2026-12-10" }),
    ).toEqual({ pct: 20, by, from: "averageCost" });
  });

  it("stays the same across a split, before and after the user confirms it", () => {
    const pctOf = (
      positions: Parameters<typeof averageCostToday>[0]["positions"],
      unconfirmedSplits: (typeof split)[],
    ) =>
      expectedReturn(aCase, {
        averageCost: averageCostToday({ positions, unconfirmedSplits }, "ACME"),
        splits: [split],
        today: "2026-12-10",
      })?.pct;
    expect(pctOf([position], [split])).toBe(20);
    const confirmed = {
      symbol: "ACME",
      quantity: 8,
      lots: [
        { quantity: 2, costPerShare: 35 },
        { quantity: 6, costPerShare: 55 },
      ],
    };
    expect(pctOf([confirmed], [])).toBe(20);
  });
});
