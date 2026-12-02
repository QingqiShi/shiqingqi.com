import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { correctData } from "../corrections/correct-data.ts";
import { dailyBars } from "../fund-schema.ts";
import nvdaPriceHistory from "./fixtures/nvda-price-history.json";
import { getBars } from "./get-bars.ts";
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

describe("refreshMarketData", () => {
  let db: TestDb;
  beforeAll(async () => {
    db = await createTestDb();
    await refreshMarketData(db, {
      now: new Date("2024-06-07T22:00:00Z"),
      provider: providerWith(beforeSplit),
      symbols: ["NVDA"],
    });
    await refreshMarketData(db, {
      now: new Date("2026-11-24T22:00:00Z"),
      provider: providerWith(afterSplit),
      symbols: ["NVDA"],
    });
  });
  afterAll(async () => {
    await db.close();
  });

  it("keeps each raw row as first fetched and gives prices as traded across a split", async () => {
    const stored = await db.select().from(dailyBars);
    expect(stored.find((row) => row.date === "2024-06-07")?.close).toBeCloseTo(
      1208.88,
      2,
    );
    expect(stored.find((row) => row.date === "2024-06-05")?.close).toBeCloseTo(
      122.44,
      2,
    );

    const bars = (
      await getBars(db, ["NVDA"], { before: "2024-06-13", sessions: 10 })
    )
      .get("NVDA")
      ?.map((bar) => [bar.date, Math.round(bar.close * 100) / 100]);
    // NVDA closed at 1224.40, 1209.98 and 1208.88 before the split.
    expect(bars).toEqual([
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
    });
    const bar = (
      await getBars(db, ["NVDA"], { from: "2024-06-05", before: "2024-06-06" })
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
