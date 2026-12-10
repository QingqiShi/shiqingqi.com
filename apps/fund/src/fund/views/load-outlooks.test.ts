import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { dailyBars, fills, marketCoverage } from "../fund-schema.ts";
import { fakeMarketProvider } from "../testing/fake-market-provider.ts";
import { readyFund } from "../testing/ready-fund.ts";
import { seed } from "../testing/seed.ts";
import { loadFundState } from "./load-fund-state.ts";
import { loadOutlooks } from "./load-outlooks.ts";

const TODAY = "2026-06-04";
const NOW = new Date("2026-06-04T22:00:00Z");
const CLOSES = [
  ["2026-06-02", 100],
  ["2026-06-03", 102],
  ["2026-06-04", 51],
] as const;

let db: TestDb;

beforeEach(async () => {
  db = await createTestDb();
  await readyFund(db);
});

afterEach(async () => {
  await db.close();
});

describe("the last close shown for an order of a stock the fund does not hold", () => {
  const outlookOf = async (provider: ReturnType<typeof fakeMarketProvider>) => {
    const teamSession = await seed.teamSession(db, "2026-06-03");
    const order = await seed.order(db, {
      teamSessionId: teamSession.id,
      symbol: "NVDA",
      side: "buy",
      quantity: 10,
      limitPrice: 100,
      placedFor: "2026-06-03",
      validUntil: "2026-06-05",
      createdAt: new Date("2026-06-03T14:00:00Z"),
    });
    const outlook = await loadOutlooks(
      db,
      await loadFundState(db, { today: TODAY }),
      [order],
      { provider, now: NOW },
    );
    return outlook(order, order.quantity).last;
  };

  it("comes from the source, and nothing about the stock is stored", async () => {
    const provider = fakeMarketProvider({ closes: { NVDA: CLOSES } });
    expect(await outlookOf(provider)).toEqual({ price: 51, date: TODAY });
    const symbols = async (table: typeof dailyBars | typeof marketCoverage) =>
      (await db.select({ symbol: table.symbol }).from(table)).map(
        (row) => row.symbol,
      );
    expect(await symbols(dailyBars)).not.toContain("NVDA");
    expect(await symbols(marketCoverage)).not.toContain("NVDA");
  });

  it("is not shown after a split since the proposal, because the limit is in the share units from before the split", async () => {
    const provider = fakeMarketProvider({
      closes: { NVDA: CLOSES },
      splits: { NVDA: [{ date: TODAY, numerator: 2, denominator: 1 }] },
    });
    expect(await outlookOf(provider)).toBeNull();
  });

  it("is not shown when the source does not respond", async () => {
    const provider = fakeMarketProvider({ failing: ["NVDA"] });
    expect(await outlookOf(provider)).toBeNull();
  });
});

describe("the last close shown for an order of a stock first bought today", () => {
  it("comes from the source while the database has no close of the stock yet", async () => {
    const teamSession = await seed.teamSession(db, "2026-06-03");
    const order = await seed.order(db, {
      teamSessionId: teamSession.id,
      symbol: "NVDA",
      side: "buy",
      quantity: 10,
      limitPrice: 105,
      placedFor: TODAY,
      validUntil: "2026-06-05",
      createdAt: new Date("2026-06-03T14:00:00Z"),
    });
    await db.insert(fills).values({
      orderId: order.id,
      symbol: "NVDA",
      side: "buy",
      quantity: 4,
      price: 104,
      fee: 1,
      filledOn: TODAY,
    });
    const provider = fakeMarketProvider({
      closes: { NVDA: CLOSES.slice(0, 2) },
    });
    const outlook = await loadOutlooks(
      db,
      await loadFundState(db, { today: TODAY }),
      [order],
      { provider, now: new Date("2026-06-04T15:00:00Z") },
    );
    expect(outlook(order, 6).last).toEqual({ price: 102, date: "2026-06-03" });
  });
});
