import { expect, it } from "vitest";
import { derivePortfolio } from "../ledger/derive-portfolio.ts";
import { fundRecord, fundStartOn } from "../ledger/fund-record.ts";
import { roundCents } from "../ledger/round-cents.ts";
import { shadowAccount } from "../ledger/shadow-account.ts";
import { TEST_FIXTURES } from "../ledger/test-fixtures.ts";
import { valueAtPrices } from "../ledger/value-at-prices.ts";
import { moneyFlow } from "./money-flow.ts";

const { fill } = TEST_FIXTURES;
const SPLITS = { confirmed: [], unconfirmed: [] };

/** A fund that started with a lot, and has since sold part of it, bought another, got a dividend and a deposit. */
function fundAt(prices: Record<string, number>) {
  const ledger = {
    fills: [
      fill({
        symbol: "AAA",
        side: "buy",
        quantity: 7,
        price: 100,
        fee: 1,
        filledOn: "2026-11-04",
      }),
      fill({
        symbol: "AAA",
        side: "sell",
        quantity: 3,
        price: 131.37,
        fee: 1.13,
        filledOn: "2026-11-10",
      }),
      fill({
        symbol: "BBB",
        side: "buy",
        quantity: 3,
        price: 33.33,
        fee: 1,
        filledOn: "2026-11-11",
      }),
    ],
    splits: [],
    spinOffs: [],
    cashEntries: [
      { date: "2026-11-04", kind: "deposit" as const, amountUsd: 5000 },
      {
        date: "2026-11-10",
        kind: "dividend" as const,
        amountUsd: 4.25,
        taxWithheldUsd: 0.75,
      },
      { date: "2026-11-12", kind: "deposit" as const, amountUsd: 200 },
    ],
  };
  const { start, ledgerStart, deposits } = fundRecord(
    ledger,
    fundStartOn("2026-11-09"),
    {
      priceOf: () => ({ price: 120, date: "2026-11-06" }),
      splits: SPLITS,
      benchmarkClose: 5000,
    },
  );
  const portfolio = valueAtPrices(
    derivePortfolio({ ...ledger, asOf: "2026-11-13", start: ledgerStart }),
    (symbol) => ({ price: prices[symbol], date: "2026-11-13" }),
    SPLITS,
  );
  const flow = moneyFlow({
    startValue: start.value,
    invested: shadowAccount(deposits, "2026-11-13").invested,
    dividends: portfolio.dividends,
    fees: portfolio.fees,
    nav: portfolio.nav,
    teamExpenses: 12.34,
  });
  const unrealised = portfolio.positions.reduce(
    (sum, position) => sum + position.unrealisedPnl,
    0,
  );
  return {
    start,
    portfolio,
    flow,
    profitBeforeCommissions: roundCents(
      portfolio.realisedPnl + unrealised + portfolio.fees,
    ),
  };
}

it("adds up to the cent, and counts each commission once", () => {
  const { start, portfolio, flow, profitBeforeCommissions } = fundAt({
    AAA: 140.01,
    BBB: 30.07,
  });

  expect(flow.steps.map(({ kind, amount }) => [kind, amount])).toEqual([
    ["prices", profitBeforeCommissions],
    ["dividends", 4.25],
    ["commissions", -2.13],
    ["team", -12.34],
  ]);
  // 3 sold at 131.37 and 4 held at 140.01, from 120; 3 held at 30.07, from 33.33.
  expect(profitBeforeCommissions).toBe(104.37);
  expect(flow.added).toBe(200);
  expect(flow.value).toBe(roundCents(portfolio.nav - 12.34));
  expect(flow.steps.at(-1)?.to).toBe(flow.made);
  expect(roundCents(start.value + flow.added + flow.made)).toBe(flow.value);
});

it("goes below zero when the stocks fell, and leaves out what is zero", () => {
  const { flow } = fundAt({ AAA: 90, BBB: 30 });
  expect(flow.made).toBeLessThan(0);
  expect(flow.steps[0]).toMatchObject({ kind: "prices", from: 0 });
  expect(flow.steps.at(-1)?.to).toBe(flow.made);

  expect(
    moneyFlow({
      startValue: 100,
      invested: 100,
      dividends: 0,
      fees: 0,
      nav: 100,
      teamExpenses: 1.5,
    }).steps,
  ).toEqual([{ kind: "team", amount: -1.5, from: 0, to: -1.5 }]);
});

it("still adds up when the team's cost ends in half a cent", () => {
  const { steps, made, value } = moneyFlow({
    startValue: 100,
    invested: 100,
    dividends: 0,
    fees: 0,
    nav: 101,
    teamExpenses: 0.125,
  });
  expect(value).toBe(100.88);
  expect(steps.at(-1)?.to).toBe(made);
});
