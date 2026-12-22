import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { dailyBars, fills } from "../fund-schema.ts";
import { fakeMarketProvider } from "../testing/fake-market-provider.ts";
import { readyFund } from "../testing/ready-fund.ts";
import { seed } from "../testing/seed.ts";
import { inNewYork } from "../testing/set-new-york-clock.ts";
import { BENCHMARK_SYMBOL } from "../trading-terms.ts";
import { loadLiveValuation } from "../views/load-live-valuation.ts";
import { storedPriceStarts } from "./book-symbols.ts";
import { getCloses } from "./get-closes.ts";
import { refreshMarketData } from "./refresh-market-data.ts";
import type { LiveQuote } from "./types.ts";
import { writeLiveCloses } from "./write-live-closes.ts";

const TUESDAY = "2026-06-02";
const WEDNESDAY = "2026-06-03";
const SATURDAY = "2026-06-06";

let db: TestDb;

beforeEach(async () => {
  db = await createTestDb();
  await readyFund(db);
  const teamSession = await seed.teamSession(db, "2026-06-01");
  const order = await seed.order(db, {
    teamSessionId: teamSession.id,
    symbol: "AAPL",
    side: "buy",
    quantity: 10,
    limitPrice: 200,
    placedFor: "2026-06-01",
    validUntil: "2026-06-01",
    status: "filled",
  });
  await db.insert(fills).values({
    orderId: order.id,
    symbol: "AAPL",
    side: "buy",
    quantity: 10,
    price: 200,
    fee: 0,
    filledOn: "2026-06-01",
  });
  await seed.closes(db, "AAPL", [
    ["2026-06-01", 200],
    [TUESDAY, 210],
  ]);
});

afterEach(async () => {
  await db.close();
});

const regularQuote = (
  symbol: string,
  date: string,
  price: number,
): LiveQuote => ({
  symbol,
  marketState: "regular",
  pre: null,
  regular: { price, time: inNewYork(date, "10:30").toISOString() },
  post: null,
});

const writeLive = async (quotes: LiveQuote[], now: Date) =>
  writeLiveCloses(db, { quotes, now, stored: await storedPriceStarts(db) });

const aaplRow = async (date: string) =>
  (
    await db
      .select({ close: dailyBars.close, provisional: dailyBars.provisional })
      .from(dailyBars)
      .where(and(eq(dailyBars.symbol, "AAPL"), eq(dailyBars.date, date)))
  ).at(0);

const lastClose = async (provisional?: boolean) =>
  (
    await getCloses(db, ["AAPL"], {
      before: "2026-06-04",
      tradingDays: 1,
      provisional,
    })
  )
    .get("AAPL")
    ?.at(-1);

describe("today's provisional close", () => {
  it("is skipped by a reader unless the reader asks for it, and is never written on a day that is not a trading day", async () => {
    expect(
      await writeLive(
        [regularQuote("AAPL", WEDNESDAY, 220)],
        inNewYork(WEDNESDAY, "10:31"),
      ),
    ).toEqual({ changed: 1, final: 0 });
    expect(await lastClose()).toMatchObject({ date: TUESDAY, close: 210 });
    expect(await lastClose(true)).toMatchObject({
      date: WEDNESDAY,
      close: 220,
    });

    expect(
      await writeLive(
        [regularQuote("AAPL", SATURDAY, 221)],
        inNewYork(SATURDAY, "10:31"),
      ),
    ).toEqual({ changed: 0, final: 0 });
    expect(await aaplRow(SATURDAY)).toBeUndefined();
  });

  it("is replaced by the final close read after the regular session; only the daily price job replaces that final close, and only today's", async () => {
    await writeLive(
      [regularQuote("AAPL", WEDNESDAY, 220)],
      inNewYork(WEDNESDAY, "10:31"),
    );
    const closes = (wednesday: number, tuesday = 210) =>
      fakeMarketProvider({
        closes: {
          AAPL: [
            ["2026-06-01", 200],
            [TUESDAY, tuesday],
            [WEDNESDAY, wednesday],
          ],
        },
      });
    await refreshMarketData(db, {
      now: inNewYork(WEDNESDAY, "16:01"),
      provider: closes(222),
      symbols: ["AAPL"],
    });
    expect(await aaplRow(WEDNESDAY)).toEqual({
      close: 222,
      provisional: false,
    });
    expect(await lastClose()).toMatchObject({ date: WEDNESDAY, close: 222 });

    await writeLive(
      [{ ...regularQuote("AAPL", WEDNESDAY, 225), marketState: "post" }],
      inNewYork(WEDNESDAY, "16:05"),
    );
    await refreshMarketData(db, {
      now: inNewYork(WEDNESDAY, "17:00"),
      provider: closes(224),
      symbols: ["AAPL"],
    });
    expect(await aaplRow(WEDNESDAY)).toEqual({
      close: 222,
      provisional: false,
    });

    await refreshMarketData(db, {
      now: inNewYork(WEDNESDAY, "21:00"),
      provider: closes(223, 211),
      symbols: ["AAPL"],
      replacesToday: true,
    });
    expect(await aaplRow(WEDNESDAY)).toEqual({
      close: 223,
      provisional: false,
    });
    expect(await aaplRow(TUESDAY)).toEqual({ close: 210, provisional: false });
  });
});

describe("the live valuation", () => {
  it("writes today's close final after the regular session, values the holding at its post-market price without writing it, keeps the S&P 500 at its close, and makes a past provisional close final", async () => {
    await seed.closes(db, BENCHMARK_SYMBOL, [["2026-06-01", 5000]]);
    await db.insert(dailyBars).values({
      symbol: BENCHMARK_SYMBOL,
      date: TUESDAY,
      close: 5050,
      provisional: true,
    });
    const provider = fakeMarketProvider({
      closes: {
        [BENCHMARK_SYMBOL]: [
          ["2026-06-01", 5000],
          [TUESDAY, 5060],
          [WEDNESDAY, 5100],
        ],
      },
      quotes: {
        AAPL: {
          marketState: "post",
          pre: null,
          regular: {
            price: 220,
            time: inNewYork(WEDNESDAY, "16:00").toISOString(),
          },
          post: {
            price: 230,
            time: inNewYork(WEDNESDAY, "17:59").toISOString(),
          },
        },
        [BENCHMARK_SYMBOL]: {
          marketState: "post",
          pre: null,
          regular: {
            price: 5100,
            time: inNewYork(WEDNESDAY, "16:00").toISOString(),
          },
          post: null,
        },
      },
    });

    const live = await loadLiveValuation(db, {
      provider,
      now: inNewYork(WEDNESDAY, "18:00"),
    });

    expect(live).toMatchObject({
      phase: "post",
      at: inNewYork(WEDNESDAY, "17:59").toISOString(),
      nav: 25_300,
      benchmarkClose: WEDNESDAY,
      newestClose: WEDNESDAY,
    });
    expect(live?.returnPct).toBeCloseTo(1.2);
    expect(live?.benchmarkPct).toBeCloseTo(2);
    expect(live?.finalised).toBeGreaterThan(0);
    expect(await aaplRow(WEDNESDAY)).toEqual({
      close: 220,
      provisional: false,
    });
    const benchmark = await getCloses(db, [BENCHMARK_SYMBOL], {
      before: WEDNESDAY,
      tradingDays: 1,
    });
    expect(benchmark.get(BENCHMARK_SYMBOL)?.at(-1)).toMatchObject({
      date: TUESDAY,
      close: 5060,
    });
  });
});
