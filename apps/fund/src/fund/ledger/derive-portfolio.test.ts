import { describe, expect, it } from "vitest";
import { derivePortfolio } from "./derive-portfolio.ts";
import { TEST_FIXTURES } from "./test-fixtures.ts";

const { fill } = TEST_FIXTURES;
const deposit = {
  date: "2026-01-02",
  kind: "deposit",
  amountUsd: 25_000,
} as const;

describe("derivePortfolio", () => {
  it("sells the oldest lots first", () => {
    const portfolio = derivePortfolio({
      fills: [
        fill({
          symbol: "AAPL",
          side: "sell",
          quantity: 15,
          price: 150,
          filledOn: "2026-02-20",
        }),
        fill({
          symbol: "AAPL",
          side: "buy",
          quantity: 10,
          price: 120,
          filledOn: "2026-01-12",
        }),
        fill({
          symbol: "AAPL",
          side: "buy",
          quantity: 10,
          price: 100,
          filledOn: "2026-01-05",
        }),
      ],
      splits: [],
      spinOffs: [],
      cashEntries: [deposit],
      asOf: "2026-02-20",
    });

    expect(portfolio.cash).toBe(25_000 - 1000 - 1200 + 2250);
    // 2250 of proceeds less 10 × 100 and 5 × 120 of cost.
    expect(portfolio.realisedPnl).toBe(650);
    expect(portfolio.positions).toEqual([
      expect.objectContaining({
        symbol: "AAPL",
        quantity: 5,
        cost: 600,
        lots: [expect.objectContaining({ openedOn: "2026-01-12" })],
      }),
    ]);
  });

  it("puts the commission of a buy into the cost of its lot and takes the commission of a sell from its proceeds", () => {
    const fills = [
      fill({
        symbol: "AAPL",
        side: "buy",
        quantity: 10,
        price: 100,
        fee: 1,
        filledOn: "2026-01-05",
      }),
      fill({
        symbol: "AAPL",
        side: "sell",
        quantity: 4,
        price: 150,
        fee: 1,
        filledOn: "2026-02-20",
      }),
    ];
    const on = (asOf: string) =>
      derivePortfolio({
        fills,
        splits: [],
        spinOffs: [],
        cashEntries: [deposit],
        asOf,
      });

    expect(on("2026-01-05")).toMatchObject({
      cash: 25_000 - 1001,
      fees: 1,
      positions: [
        { quantity: 10, cost: 1001, lots: [{ costPerShare: 100.1 }] },
      ],
    });
    // 600 of proceeds less 1 of commission, against 4 × 100.10 of cost.
    expect(on("2026-02-20")).toMatchObject({
      cash: 25_000 - 1001 + 599,
      realisedPnl: 198.6,
      fees: 2,
      positions: [{ quantity: 6, cost: 600.6 }],
    });
  });

  it("keeps a lot unsellable for 29 days and makes it sellable on day 30", () => {
    const fills = [
      fill({
        symbol: "MSFT",
        side: "buy",
        quantity: 10,
        price: 400,
        filledOn: "2026-03-02",
      }),
    ];
    const on = (asOf: string) =>
      derivePortfolio({
        fills,
        splits: [],
        spinOffs: [],
        cashEntries: [deposit],
        asOf,
      }).positions;

    expect(on("2026-03-01")).toEqual([]);
    expect(on("2026-03-31")[0]).toMatchObject({
      quantity: 10,
      sellableQuantity: 0,
      lots: [{ sellableOn: "2026-04-01" }],
    });
    expect(on("2026-04-01")[0]?.sellableQuantity).toBe(10);
  });

  it("splits the position, keeps whole shares and pays the fractional share left over", () => {
    const fills = [
      fill({
        symbol: "NVDA",
        side: "buy",
        quantity: 3,
        price: 900,
        filledOn: "2026-01-05",
      }),
      fill({
        symbol: "NVDA",
        side: "buy",
        quantity: 2,
        price: 1200,
        filledOn: "2026-01-06",
      }),
      // Bought on the split date, in the new units.
      fill({
        symbol: "NVDA",
        side: "buy",
        quantity: 1,
        price: 70,
        filledOn: "2026-02-10",
      }),
    ];
    const splits = [
      { symbol: "NVDA", date: "2026-02-10", numerator: 3, denominator: 2 },
    ];
    // 5 shares become 7.5: 7 stay and the user records 325 for half a share.
    const portfolio = derivePortfolio({
      fills,
      splits,
      spinOffs: [],
      cashEntries: [
        deposit,
        { date: "2026-02-10", kind: "split_cash", amountUsd: 325 },
      ],
      asOf: "2026-02-10",
    });
    expect(portfolio.positions[0]).toMatchObject({
      quantity: 8,
      lots: [
        {
          openedOn: "2026-01-05",
          quantity: 4,
          costPerShare: 600,
          sellableOn: "2026-02-04",
        },
        { openedOn: "2026-01-06", quantity: 3, costPerShare: 800 },
        { openedOn: "2026-02-10", quantity: 1, costPerShare: 70 },
      ],
    });
    // The half share cost 300 and was paid 325.
    expect(portfolio.realisedPnl).toBe(25);
    expect(portfolio.cash).toBe(25_000 - 2700 - 2400 - 70 + 325);
  });

  it("joins the lots of a reverse split as a broker does: whole shares of the position, the fraction in cash", () => {
    const fills = [100, 110, 120].map((price, day) =>
      fill({
        symbol: "MSFT",
        side: "buy",
        quantity: 5,
        price,
        filledOn: `2026-01-0${String(5 + day)}`,
      }),
    );
    // 15 shares, 1 for 10: 1 share and half a share in cash.
    const portfolio = derivePortfolio({
      fills,
      spinOffs: [],
      splits: [
        { symbol: "MSFT", date: "2026-03-02", numerator: 1, denominator: 10 },
      ],
      cashEntries: [
        deposit,
        { date: "2026-03-02", kind: "split_cash", amountUsd: 560 },
      ],
      asOf: "2026-03-02",
    });
    // Each lot is left with half a share; the oldest gets the whole one.
    expect(portfolio.positions).toEqual([
      expect.objectContaining({
        quantity: 1,
        cost: 1100,
        lots: [
          expect.objectContaining({
            openedOn: "2026-01-05",
            sellableOn: "2026-02-04",
            quantity: 1,
            costPerShare: 1100,
          }),
        ],
      }),
    ]);
    // 1650 of cost: 1100 stays, the half share took 550 and was paid 560.
    expect(portfolio.realisedPnl).toBe(10);
    expect(portfolio.cash).toBe(25_000 - 1650 + 560);
  });

  it("gives a share left over to the lot with the largest fractional share, and moves its cost with it", () => {
    const portfolio = derivePortfolio({
      fills: [
        fill({
          symbol: "MSFT",
          side: "buy",
          quantity: 1,
          price: 100,
          filledOn: "2026-01-05",
        }),
        fill({
          symbol: "MSFT",
          side: "buy",
          quantity: 4,
          price: 200,
          filledOn: "2026-01-06",
        }),
      ],
      // 5 shares, 2 for 5: exactly 2 shares, from 0.4 and 1.6.
      spinOffs: [],
      splits: [
        { symbol: "MSFT", date: "2026-03-02", numerator: 2, denominator: 5 },
      ],
      cashEntries: [deposit],
      asOf: "2026-03-02",
    });
    expect(portfolio.positions[0]).toMatchObject({
      quantity: 2,
      cost: 900,
      lots: [{ openedOn: "2026-01-06", quantity: 2, costPerShare: 450 }],
    });
    expect(portfolio.realisedPnl).toBe(0);
  });

  it("ends a position that a split leaves below one share", () => {
    const portfolio = derivePortfolio({
      fills: [
        fill({
          symbol: "MSFT",
          side: "buy",
          quantity: 5,
          price: 100,
          filledOn: "2026-01-05",
        }),
      ],
      spinOffs: [],
      splits: [
        { symbol: "MSFT", date: "2026-03-02", numerator: 1, denominator: 10 },
      ],
      cashEntries: [
        deposit,
        { date: "2026-03-02", kind: "split_cash", amountUsd: 480 },
      ],
      asOf: "2026-03-02",
    });
    expect(portfolio.positions).toEqual([]);
    expect(portfolio.realisedPnl).toBe(-20);
    expect(portfolio.cash).toBe(25_000 - 500 + 480);
  });

  it("gives a spin-off's shares to the larger parent lot, keeps the total cost, and books shares with no parent lot at zero cost", () => {
    const spinOff = {
      parentSymbol: "HON",
      date: "2026-03-02",
      newSymbol: "SOLS",
      shares: 1,
      cashUsd: 0,
      costShare: 0.1,
      cashCostShare: 0,
    };
    const portfolio = derivePortfolio({
      fills: [
        fill({
          symbol: "HON",
          side: "buy",
          quantity: 1,
          price: 200,
          filledOn: "2026-01-05",
        }),
        fill({
          symbol: "HON",
          side: "buy",
          quantity: 7,
          price: 200,
          filledOn: "2026-02-17",
        }),
      ],
      splits: [],
      spinOffs: [spinOff],
      cashEntries: [deposit],
      asOf: "2026-03-02",
    });
    expect(portfolio.positions).toEqual([
      expect.objectContaining({ symbol: "HON", quantity: 8, cost: 1440 }),
      expect.objectContaining({
        symbol: "SOLS",
        quantity: 1,
        cost: 160,
        lots: [
          expect.objectContaining({
            openedOn: "2026-02-17",
            sellableOn: "2026-03-19",
          }),
        ],
      }),
    ]);

    const orphan = derivePortfolio({
      fills: [],
      splits: [],
      spinOffs: [spinOff],
      cashEntries: [deposit],
      asOf: "2026-03-02",
    });
    expect(orphan.positions).toEqual([
      expect.objectContaining({
        symbol: "SOLS",
        quantity: 1,
        cost: 0,
        lots: [
          expect.objectContaining({
            openedOn: "2026-03-02",
            sellableOn: "2026-04-01",
          }),
        ],
      }),
    ]);
  });
});
