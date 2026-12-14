import { expect, it } from "vitest";
import { spendingRate } from "./spending-rate.ts";

const today = "2026-03-20";
const netValue = 10_000;

it("annualises spending over the days since the start while the fund is younger than 30 days", () => {
  // Started two days ago: $10 a day over the start, yesterday and today.
  expect(
    spendingRate({ spentUsd: 30, startedOn: "2026-03-18", today, netValue }),
  ).toEqual({ days: 3, yearlyReturnToCoverPct: 36.5 });
  // The same $10 a day over the last 30 days of an older fund.
  expect(
    spendingRate({ spentUsd: 300, startedOn: "2025-12-01", today, netValue }),
  ).toEqual({ days: 30, yearlyReturnToCoverPct: 36.5 });
  expect(
    spendingRate({ spentUsd: 10, startedOn: today, today, netValue }),
  ).toEqual({ days: 1, yearlyReturnToCoverPct: 36.5 });
});
