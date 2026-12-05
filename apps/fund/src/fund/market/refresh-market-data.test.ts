import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { correctData } from "../corrections/correct-data.ts";
import { dailyBars, fills, marketCoverage } from "../fund-schema.ts";
import { fakeMarketProvider } from "../testing/fake-market-provider.ts";
import { seed } from "../testing/seed.ts";
import { ensurePrices } from "./ensure-prices.ts";
import nvdaPriceHistory from "./fixtures/nvda-price-history.json";
import { getCloses } from "./get-closes.ts";
import { getDividends } from "./get-dividends.ts";
import { getSplits } from "./get-splits.ts";
import { refreshMarketData } from "./refresh-market-data.ts";
import type { MarketProvider, PriceHistory } from "./types.ts";

/** NVDA as Yahoo gave it after its 10-for-1 split of 2024-06-10: past prices are restated. */
const afterSplit: PriceHistory = nvdaPriceHistory;

/**
 * The same source on the evening of 2024-06-07, before the split: prices
 * as traded, which is the recorded answer times 10. Its first day is left
 * out, so that a later fetch adds it in the new units.
 */
const beforeSplit: PriceHistory = {
  ...afterSplit,
  regularSession: {
    start: "2024-06-07T13:30:00.000Z",
    end: "2024-06-07T20:00:00.000Z",
  },
  bars: afterSplit.bars
    .filter((bar) => bar.time >= "2024-06-06" && bar.time < "2024-06-08")
    .map((bar) => ({
      ...bar,
      open: (bar.open ?? 0) * 10,
      high: (bar.high ?? 0) * 10,
      low: (bar.low ?? 0) * 10,
      close: (bar.close ?? 0) * 10,
      volume: Math.round((bar.volume ?? 0) / 10),
    })),
  dividends: [],
  splits: [],
};

function providerWith(history: PriceHistory): MarketProvider {
  const empty: PriceHistory = {
    ...history,
    bars: [],
    dividends: [],
    splits: [],
  };
  return {
    source: "yahoo",
    priceHistory: (symbol) =>
      Promise.resolve(symbol === "NVDA" ? history : empty),
    profile: (symbol) =>
      Promise.resolve(
        symbol === "NVDA"
          ? { name: "NVIDIA", sector: null, industry: null }
          : null,
      ),
  };
}

const AFTER = new Date("2026-11-24T22:00:00Z");

describe("stored prices", () => {
  let db: TestDb;
  beforeAll(async () => {
    db = await createTestDb();
    const wants = [{ symbol: "NVDA", from: "2024-06-01" }];
    await ensurePrices(db, {
      now: new Date("2024-06-07T22:00:00Z"),
      provider: providerWith(beforeSplit),
      wants,
      force: true,
    });
    await ensurePrices(db, {
      now: AFTER,
      provider: providerWith(afterSplit),
      wants,
      force: true,
    });
  });
  afterAll(async () => {
    await db.close();
  });

  it("stores each close as traded on its date, whether fetched before or after a split", async () => {
    const stored = (
      await db.select().from(dailyBars).orderBy(dailyBars.date)
    ).map((row) => [row.date, Math.round(row.close * 100) / 100]);
    const closes = (
      await getCloses(db, ["NVDA"], { before: "2024-06-13", sessions: 10 })
    )
      .get("NVDA")
      ?.map((row) => [row.date, Math.round(row.close * 100) / 100]);
    expect(closes).toEqual(stored);
    // NVDA closed at 1224.40, 1209.98 and 1208.88 before the split; the
    // fetch after it gave 2024-06-05 restated, at 122.44.
    expect(closes).toEqual([
      ["2024-06-05", 1224.4],
      ["2024-06-06", 1209.98],
      ["2024-06-07", 1208.88],
      ["2024-06-10", 121.79],
      ["2024-06-11", 120.91],
      ["2024-06-12", 125.2],
    ]);

    const [split] = await getSplits(db, ["NVDA"]);
    expect(split).toMatchObject({
      date: "2024-06-10",
      numerator: 10,
      denominator: 1,
    });
    const [dividend] = await getDividends(db, ["NVDA"], {
      before: "2024-06-13",
    });
    expect(dividend).toMatchObject({ exDate: "2024-06-11", amount: 0.01 });
  });

  it("applies a correction after the split conversion", async () => {
    await correctData(db, {
      kind: "bar",
      symbol: "NVDA",
      date: "2024-06-05",
      field: "close",
      value: 1230,
      basis: "Rehearsal: the exchange's official close.",
      author: "analyst-tech",
      provider: providerWith(afterSplit),
      now: AFTER,
    });
    const bar = (
      await getCloses(db, ["NVDA"], {
        from: "2024-06-05",
        before: "2024-06-06",
      })
    )
      .get("NVDA")
      ?.at(0);
    expect(bar?.close).toBe(1230);
    expect(bar?.corrections).toEqual([
      expect.objectContaining({ field: "close", corrected: 1230 }),
    ]);
    expect(bar?.corrections[0]?.raw).toBeCloseTo(1224.4, 2);
  });
});

describe("refreshMarketData", () => {
  it("stores the closes of a held stock from its first fill, also when a later refresh asks the source for a week before its last close, and nothing of a stock the book does not read", async () => {
    const db = await createTestDb();
    try {
      await seed.instruments(db);
      const meeting = await seed.meeting(db, "2026-11-02");
      const order = await seed.order(db, {
        meetingId: meeting.id,
        symbol: "AAPL",
        side: "buy",
        quantity: 1,
        limitPrice: 100,
        placedFor: "2026-11-02",
        validUntil: "2026-11-06",
        status: "expired",
      });
      await db.insert(fills).values({
        orderId: order.id,
        symbol: "AAPL",
        side: "buy",
        quantity: 1,
        price: 100,
        fee: 1,
        filledOn: "2026-11-05",
      });
      const closes: [string, number][] = [
        ["2026-11-03", 95],
        ["2026-11-04", 96],
        ["2026-11-05", 100],
        ["2026-11-06", 101],
        ["2026-11-09", 102],
        ["2026-11-12", 104],
      ];
      const provider = fakeMarketProvider({
        closes: { AAPL: closes, MSFT: closes },
      });
      for (const now of ["2026-11-06T22:00:00Z", "2026-11-12T22:00:00Z"]) {
        await refreshMarketData(db, {
          now: new Date(now),
          provider,
          symbols: ["AAPL", "MSFT"],
        });
      }
      const stored = await db
        .select({ symbol: dailyBars.symbol, date: dailyBars.date })
        .from(dailyBars)
        .orderBy(dailyBars.date);
      expect(stored).toEqual([
        { symbol: "AAPL", date: "2026-11-05" },
        { symbol: "AAPL", date: "2026-11-06" },
        { symbol: "AAPL", date: "2026-11-09" },
        { symbol: "AAPL", date: "2026-11-12" },
      ]);
      expect(await db.select().from(marketCoverage)).toMatchObject([
        { symbol: "AAPL", fetchedFrom: "2026-11-05" },
      ]);
    } finally {
      await db.close();
    }
  });
});
