import { describe, expect, it } from "vitest";
import { createTestDb } from "#src/db/testing/create-test-db.ts";
import { marketCoverage } from "../fund-schema.ts";
import { addDays } from "../ledger/add-days.ts";
import { fakeMarketProvider } from "../testing/fake-market-provider.ts";
import { seed } from "../testing/seed.ts";
import { addTradingDays } from "./add-trading-days.ts";
import { ensurePrices, type StoreWant } from "./ensure-prices.ts";
import { getCloses } from "./get-closes.ts";

const SPLIT = { date: "2026-11-20", numerator: 8, denominator: 1 };
/** Thursday evening in New York, before the split. */
const BEFORE_SPLIT = new Date("2026-11-19T22:00:00Z");
/** Tuesday evening in New York, after the split. */
const AFTER_SPLIT = new Date("2026-11-24T22:00:00Z");
const FIRST = "2026-06-01";
const RECENT = "2026-11-02";

/** As traded: about 800 before the 8-for-1 split and about 100 after it. */
const CLOSES: [string, number][] = [];
for (let date = FIRST; date <= "2026-11-24"; date = addTradingDays(date, 1)) {
  CLOSES.push([date, (date < SPLIT.date ? 800 : 100) + CLOSES.length / 4]);
}

type Step = { now: Date; want: Omit<StoreWant, "symbol"> };

/** The closes of SNDK as `getCloses` gives them after the fetches of `steps`, in order. */
async function barsAfter(steps: Step[]) {
  const db = await createTestDb();
  try {
    await seed.instruments(db);
    const provider = fakeMarketProvider({
      closes: { SNDK: CLOSES },
      splits: { SNDK: [SPLIT] },
    });
    for (const { now, want } of steps) {
      const { failures } = await ensurePrices(db, {
        provider,
        now,
        wants: [{ symbol: "SNDK", ...want }],
      });
      expect(failures).toEqual([]);
    }
    const closes = await getCloses(db, ["SNDK"], {
      from: FIRST,
      before: addDays("2026-11-24", 1),
    });
    return (closes.get("SNDK") ?? []).map((row) => ({
      date: row.date,
      close: Number(row.close.toFixed(6)),
    }));
  } finally {
    await db.close();
  }
}

describe("ensurePrices", () => {
  it("gives the same price as traded on each date whichever range was fetched first, across a split", async () => {
    const recentThenOlder = await barsAfter([
      { now: BEFORE_SPLIT, want: { from: RECENT } },
      { now: AFTER_SPLIT, want: { from: FIRST, before: RECENT } },
    ]);
    const olderThenRecent = await barsAfter([
      { now: BEFORE_SPLIT, want: { from: FIRST, before: RECENT } },
      { now: AFTER_SPLIT, want: { from: RECENT } },
    ]);
    const atOnce = await barsAfter([
      { now: AFTER_SPLIT, want: { from: FIRST } },
    ]);

    expect(atOnce.map((row) => [row.date, row.close])).toEqual(
      CLOSES.map(([date, close]) => [date, Number(close.toFixed(6))]),
    );
    expect(recentThenOlder).toEqual(atOnce);
    expect(olderThenRecent).toEqual(atOnce);
    // Three databases in a row: on a busy machine this test took more than 30 s.
  }, 120_000);

  it("does not fetch the dates between a coverage that ended long ago and what is wanted now", async () => {
    const db = await createTestDb();
    try {
      await seed.instruments(db);
      const provider = fakeMarketProvider({ closes: { SNDK: CLOSES } });
      await ensurePrices(db, {
        provider,
        now: new Date("2026-06-19T22:00:00Z"),
        wants: [{ symbol: "SNDK", from: "2026-06-05" }],
      });
      await ensurePrices(db, {
        provider,
        now: AFTER_SPLIT,
        wants: [{ symbol: "SNDK", from: RECENT }],
      });
      expect(provider.calls.map((call) => call.from)).toEqual([
        "2026-06-05",
        RECENT,
      ]);
      const [coverage] = await db.select().from(marketCoverage);
      expect(coverage).toMatchObject({
        fetchedFrom: RECENT,
        fetchedThrough: "2026-11-24",
      });
    } finally {
      await db.close();
    }
  });
});
