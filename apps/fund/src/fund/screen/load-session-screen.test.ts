import { describe, expect, it } from "vitest";
import type { ScreenedStock } from "../market/types.ts";
import { fakeMarketProvider } from "../testing/fake-market-provider.ts";
import { loadSessionScreen } from "./load-session-screen.ts";

function stock(symbol: string, movePct = 0): ScreenedStock {
  return {
    symbol,
    name: `${symbol} Inc.`,
    marketValueUsd: 5_000_000_000,
    price: 50,
    movePct,
    yearMovePct: null,
    trailingPe: null,
    forwardPe: null,
    fiftyTwoWeekHigh: null,
    fiftyTwoWeekLow: null,
    averageDailyVolume3Month: null,
    priceToBook: null,
    epsTrailingTwelveMonths: null,
  };
}

const CRITERIA = {
  writtenAt: new Date("2026-11-20T15:00:00Z"),
  conditions: [
    { measure: "return_on_capital_pct" as const, above: 20, below: null },
  ],
  moverMovePct: 7,
  moverMinMarketValueUsd: 0,
  reason: "[made-up] Businesses that earn well on their capital.",
};

describe("loadSessionScreen", () => {
  it("lists a stock that the team passed on like any other, with its case", async () => {
    const provider = fakeMarketProvider({
      screen: {
        sessionDate: "2026-11-24",
        standing: { stocks: [stock("PASSED"), stock("FRESH")], total: 2 },
        movers: { stocks: [stock("PASSED", -9)], total: 1 },
      },
    });

    const { criteria, lists } = await loadSessionScreen(provider, {
      criteria: CRITERIA,
      held: new Set(),
      cases: new Map([["PASSED", { decision: "pass" as const }]]),
    });

    expect(criteria?.writtenOn).toBe("2026-11-20");
    expect(lists?.standing.stocks.map(({ symbol }) => symbol)).toEqual([
      "PASSED",
      "FRESH",
    ]);
    expect(lists?.standing.stocks[0].case).toEqual({ decision: "pass" });
    expect(lists?.standing.stocks[1].case).toBeNull();
    expect(lists?.movers.stocks[0].case?.decision).toBe("pass");
  });

  it("asks the source nothing while the portfolio manager has set no conditions", async () => {
    const provider = fakeMarketProvider({ failing: ["screen"] });
    await expect(
      loadSessionScreen(provider, {
        criteria: null,
        held: new Set(),
        cases: new Map(),
      }),
    ).resolves.toEqual({ criteria: null, lists: null });
  });

  it("keeps the conditions and has no lists when the source fails, so that the session still starts", async () => {
    const provider = fakeMarketProvider({ failing: ["screen"] });
    const screen = await loadSessionScreen(provider, {
      criteria: CRITERIA,
      held: new Set(),
      cases: new Map(),
    });
    expect(screen.criteria?.reason).toBe(CRITERIA.reason);
    expect(screen.lists).toBeNull();
  });

  it("has no lists when the source never answers, so that the session still starts", async () => {
    const provider = { screen: () => new Promise<never>(() => {}) };
    await expect(
      loadSessionScreen(provider, {
        criteria: CRITERIA,
        held: new Set(),
        cases: new Map(),
        deadlineMs: 10,
      }),
    ).resolves.toMatchObject({ lists: null });
  });
});
