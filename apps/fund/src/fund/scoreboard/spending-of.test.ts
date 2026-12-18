import { expect, it } from "vitest";
import { spendingOf } from "./spending-of.ts";

const expenses = [
  { date: "2026-03-02", amountUsd: 6 },
  { date: "2026-03-04", amountUsd: 4 },
];

it("takes the yearly rate over the days since the start while the fund is younger than 30 days", () => {
  const spending = spendingOf(expenses, {
    startedOn: "2026-03-02",
    today: "2026-03-06",
    netValue: 10_000,
  });

  expect(spending).toMatchObject({ last30DaysUsd: 10, daysCounted: 5 });
  // USD 10 in 5 days is USD 730 a year: 7.3% of 10,000.
  expect(spending.yearlyReturnToCoverPct).toBe(7.3);
});

it("takes the yearly rate over 30 days once the fund is older", () => {
  const spending = spendingOf(expenses, {
    startedOn: "2026-01-05",
    today: "2026-03-06",
    netValue: 10_000,
  });

  expect(spending).toMatchObject({ last30DaysUsd: 10, daysCounted: 30 });
  expect(spending.yearlyReturnToCoverPct).toBe(1.2);
});
