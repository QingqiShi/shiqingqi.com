import { expect, it } from "vitest";
import { derivePortfolio } from "./derive-portfolio.ts";
import { fundRecord, fundStartOn } from "./fund-record.ts";
import { TEST_FIXTURES } from "./test-fixtures.ts";

const { fill } = TEST_FIXTURES;

it("puts a lot held at the base close into the fund at that close, so that a later sale gains only from there", () => {
  const ledger = {
    fills: [
      fill({
        symbol: "AAPL",
        side: "buy",
        quantity: 10,
        price: 100,
        filledOn: "2026-11-04",
      }),
      fill({
        symbol: "AAPL",
        side: "sell",
        quantity: 4,
        price: 130,
        filledOn: "2026-11-10",
      }),
    ],
    splits: [],
    spinOffs: [],
    cashEntries: [
      {
        date: "2026-11-04",
        kind: "deposit" as const,
        amountUsd: 10_000,
        benchmarkShares: 2,
      },
    ],
  };
  const record = fundRecord(ledger, fundStartOn("2026-11-09"), {
    priceOf: () => ({ price: 120, date: "2026-11-06" }),
    splits: { confirmed: [], unconfirmed: [] },
    benchmarkClose: 5100,
  });

  expect(record.start).toEqual({
    date: "2026-11-09",
    baseDate: "2026-11-06",
    value: 10_200,
  });
  expect(record.deposits).toEqual([
    {
      date: "2026-11-06",
      kind: "deposit",
      amountUsd: 10_200,
      benchmarkShares: 2,
    },
  ]);
  const portfolio = derivePortfolio({
    ...ledger,
    asOf: "2026-11-10",
    start: record.ledgerStart,
  });
  expect(portfolio.realisedPnl).toBe(40);
  expect(portfolio.cash).toBe(9520);
  expect(portfolio.positions[0].lots).toEqual([
    expect.objectContaining({
      openedOn: "2026-11-04",
      sellableOn: "2026-12-04",
      quantity: 6,
      costPerShare: 120,
    }),
  ]);
});
