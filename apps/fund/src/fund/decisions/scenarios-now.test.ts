import { expect, it } from "vitest";
import { scenariosNow } from "./scenarios-now.ts";

const at = (price: number) => ({ price, by: "2027-06-01" });

it("puts the targets in the share units of the day", () => {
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
    "2026-06-01",
  );
  expect(now).toEqual({ downside: at(70), base: at(100), upside: at(150) });
});
