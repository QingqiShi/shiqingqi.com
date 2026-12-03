import { expect, test } from "vitest";
import { afterFill } from "./after-fill.ts";

test("a first buy counts at cost with its commission and leaves the fund's value as it is", () => {
  const after = afterFill(
    { side: "buy", symbol: "AAA", limitPrice: 100, open: 20 },
    { nav: 10_000, cash: 10_000, positions: [] },
  );
  expect(after).toMatchObject({ cash: 7_999, nav: 10_000, beforePct: 0 });
  expect(after?.weightPct).toBeCloseTo(20.01);
  expect(after?.cashPct).toBeCloseTo(79.99);
});

test("a buy adds to the shares held and leaves the other holdings as they are", () => {
  const after = afterFill(
    { side: "buy", symbol: "AAA", limitPrice: 100, open: 10 },
    {
      nav: 10_000,
      cash: 6_000,
      positions: [
        { symbol: "AAA", quantity: 10, marketValue: 1_500 },
        { symbol: "BBB", quantity: 5, marketValue: 2_500 },
      ],
    },
  );
  expect(after?.beforePct).toBeCloseTo(15);
  expect(after?.weightPct).toBeCloseTo(25.01);
  expect(after?.othersPct).toBeCloseTo(25);
});

test("a sell of part of a holding takes that part of its value and adds the proceeds less the commission", () => {
  const after = afterFill(
    { side: "sell", symbol: "AAA", limitPrice: 160, open: 5 },
    {
      nav: 10_000,
      cash: 8_500,
      positions: [{ symbol: "AAA", quantity: 10, marketValue: 1_500 }],
    },
  );
  expect(after).toMatchObject({ cash: 9_299, nav: 10_049 });
  expect(after?.weightPct).toBeCloseTo((750 / 10_049) * 100);
});

test("gives nothing when the cash or the shares are gone", () => {
  const portfolio = { nav: 1_000, cash: 1_000, positions: [] };
  const order = { symbol: "AAA", limitPrice: 100, open: 20 };
  expect(afterFill({ ...order, side: "buy" }, portfolio)).toBeNull();
  expect(afterFill({ ...order, side: "sell" }, portfolio)).toBeNull();
});
