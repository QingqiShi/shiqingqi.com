import { describe, expect, it } from "vitest";
import { createTestDb } from "#src/db/testing/create-test-db.ts";
import { addDays } from "../ledger/add-days.ts";
import { fakeMarketProvider } from "../testing/fake-market-provider.ts";
import { seed } from "../testing/seed.ts";
import { addSessions } from "./add-sessions.ts";
import { ensurePrices, type PriceWant } from "./ensure-prices.ts";
import { getBars } from "./get-bars.ts";

const SPLIT = { date: "2026-11-20", numerator: 8, denominator: 1 };
/** Thursday evening in New York, before the split. */
const BEFORE_SPLIT = new Date("2026-11-19T22:00:00Z");
/** Tuesday evening in New York, after the split. */
const AFTER_SPLIT = new Date("2026-11-24T22:00:00Z");
const FIRST = "2026-06-01";
const RECENT = "2026-11-02";

/** As traded: about 800 before the 8-for-1 split and about 100 after it. */
const CLOSES: [string, number][] = [];
for (let date = FIRST; date <= "2026-11-24"; date = addSessions(date, 1)) {
  CLOSES.push([date, (date < SPLIT.date ? 800 : 100) + CLOSES.length / 4]);
}

type Step = { now: Date; want: Omit<PriceWant, "symbol"> };

/** The bars of SNDK as `getBars` gives them after the fetches of `steps`, in order. */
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
    const bars = await getBars(db, ["SNDK"], {
      from: FIRST,
      before: addDays("2026-11-24", 1),
    });
    return (bars.get("SNDK") ?? []).map((bar) => ({
      date: bar.date,
      open: Number(bar.open.toFixed(6)),
      high: Number(bar.high.toFixed(6)),
      low: Number(bar.low.toFixed(6)),
      close: Number(bar.close.toFixed(6)),
      volume: bar.volume,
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

    expect(atOnce.map((bar) => [bar.date, bar.close])).toEqual(
      CLOSES.map(([date, close]) => [date, Number(close.toFixed(6))]),
    );
    expect(atOnce.every((bar) => bar.volume === 800_000)).toBe(true);
    expect(recentThenOlder).toEqual(atOnce);
    expect(olderThenRecent).toEqual(atOnce);
    // Three databases in a row: on a busy machine this test took more than 30 s.
  }, 120_000);
});
