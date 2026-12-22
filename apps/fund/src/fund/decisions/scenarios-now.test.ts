import { expect, it } from "vitest";
import { scenariosNow } from "./scenarios-now.ts";

const at = (price: number) => ({
  price,
  by: "2027-06-01",
  annualisedReturnPct: null,
});

it("puts the targets in the share units of the price and measures the returns from that price", () => {
  const now = scenariosNow(
    {
      symbol: "AAPL",
      scenarios: { downside: at(140), base: at(200), upside: at(300) },
      priceDate: "2026-05-01",
      splits: [
        { symbol: "AAPL", date: "2026-05-15", numerator: 2, denominator: 1 },
        { symbol: "MSFT", date: "2026-05-15", numerator: 3, denominator: 1 },
        { symbol: "AAPL", date: "2026-06-02", numerator: 5, denominator: 1 },
      ],
    },
    { price: 80, date: "2026-06-01" },
    "2026-06-01",
  );
  expect(now).toMatchObject({
    downside: { price: 70, annualisedReturnPct: -12.5 },
    base: { price: 100, annualisedReturnPct: 25 },
    upside: { price: 150, annualisedReturnPct: 87.5 },
  });
});
