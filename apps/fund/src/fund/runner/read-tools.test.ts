import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { upsertRoster } from "../agents/upsert-roster.ts";
import {
  dailyBars,
  dividends,
  fills,
  instruments,
  marketCoverage,
} from "../fund-schema.ts";
import { addTradingDays } from "../market/add-trading-days.ts";
import {
  fakeMarketProvider,
  type FakeMarket,
} from "../testing/fake-market-provider.ts";
import { ROSTER } from "../testing/ready-fund.ts";
import { seed } from "../testing/seed.ts";
import { handleRunnerRequest } from "./handle-runner-request.ts";
import { RUNNER_HEADERS } from "./runner-headers.ts";

const SECRET = "test-runner-secret";
/** Tuesday, 17:00 in New York. */
const TUESDAY = new Date("2026-11-24T22:00:00Z");

function closesFrom(first: string, last: string): [string, number][] {
  const closes: [string, number][] = [];
  for (let date = first; date <= last; date = addTradingDays(date, 1)) {
    closes.push([date, 100 + closes.length]);
  }
  return closes;
}

let db: TestDb;
let clock: Date;
let provider: ReturnType<typeof fakeMarketProvider>;

function setMarket(market: FakeMarket) {
  provider = fakeMarketProvider(market);
}

async function call(tool: string, input: unknown, teamSessionId?: string) {
  const response = await handleRunnerRequest(
    new Request(`http://localhost/api/runner/${tool}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${SECRET}`,
        "Content-Type": "application/json",
        [RUNNER_HEADERS.agent]:
          tool === "open_team_session" ? "pm" : "analyst-tech",
        ...(teamSessionId === undefined
          ? {}
          : { [RUNNER_HEADERS.teamSession]: teamSessionId }),
      },
      body: JSON.stringify(input),
    }),
    tool,
    {
      secret: SECRET,
      db: () => db,
      provider: () => provider,
      language: "en",
      now: () => clock,
    },
  );
  const body: unknown = await response.json();
  return { status: response.status, body };
}

const barsSchema = z.object({
  bars: z.record(z.string(), z.array(z.object({ date: z.string() }))),
});

const barDates = (body: unknown, symbol: string) =>
  (barsSchema.parse(body).bars[symbol] ?? []).map((bar) => bar.date);

const pricesCalls = () => provider.calls.length;

beforeEach(async () => {
  db = await createTestDb();
  await seed.instruments(db);
  await upsertRoster(db, ROSTER, TUESDAY);
  clock = TUESDAY;
  setMarket({
    closes: {
      AAPL: closesFrom("2025-06-02", "2026-11-24"),
      // Its first close is later than the dates an agent asks for.
      SNDK: closesFrom("2026-10-01", "2026-11-24"),
    },
  });
});

afterEach(async () => {
  await db.close();
});

/** A buy of `symbol` filled on `filledOn`, so that the book reads its prices from 10 days before that date. */
async function filledOn(symbol: string, date: string) {
  const teamSession = await seed.teamSession(db, date);
  const order = await seed.order(db, {
    teamSessionId: teamSession.id,
    symbol,
    side: "buy",
    quantity: 1,
    limitPrice: 100,
    placedFor: date,
    validUntil: date,
    status: "filled",
  });
  await db.insert(fills).values({
    orderId: order.id,
    symbol,
    side: "buy",
    quantity: 1,
    price: 100,
    fee: 1,
    filledOn: date,
  });
}

const storedOf = async (symbol: string) => ({
  bars: (
    await db
      .select({ date: dailyBars.date })
      .from(dailyBars)
      .where(eq(dailyBars.symbol, symbol))
      .orderBy(dailyBars.date)
  ).map((row) => row.date),
  coverage: await db
    .select()
    .from(marketCoverage)
    .where(eq(marketCoverage.symbol, symbol)),
  instrument: await db
    .select()
    .from(instruments)
    .where(eq(instruments.symbol, symbol)),
});

describe("the read tools", () => {
  it("answer a read of a symbol the book does not need from the source, and store nothing of it", async () => {
    setMarket({
      closes: { PLTR: closesFrom("2025-06-02", "2026-11-24") },
      dividends: { PLTR: [{ exDate: "2026-11-18", amount: 0.5 }] },
    });
    const read = await call("get_bars", { symbols: ["PLTR"], tradingDays: 5 });
    expect(read.status).toBe(200);
    expect(barDates(read.body, "PLTR")).toEqual([
      "2026-11-18",
      "2026-11-19",
      "2026-11-20",
      "2026-11-23",
      "2026-11-24",
    ]);
    expect(read.body).toMatchObject({
      coverage: { PLTR: { fetchedThrough: "2026-11-24" } },
      dividends: [{ symbol: "PLTR", exDate: "2026-11-18", amount: 0.5 }],
    });
    expect(await storedOf("PLTR")).toEqual({
      bars: [],
      coverage: [],
      instrument: [],
    });
    expect(await db.select().from(dividends)).toEqual([]);
  });

  it("answer a read of a held stock with whole trading days from the source each time, and leave its stored closes alone", async () => {
    await filledOn("AAPL", "2026-11-20");
    await seed.closes(db, "AAPL", [["2026-11-20", 999]]);
    const read = () =>
      call("get_bars", { symbols: ["AAPL"], from: "2026-11-20" });
    const first = await read();
    expect(first.status).toBe(200);
    const bars = z
      .object({
        bars: z.object({
          AAPL: z.array(
            z.object({
              date: z.string(),
              open: z.number(),
              close: z.number(),
              volume: z.number(),
            }),
          ),
        }),
      })
      .parse(first.body).bars.AAPL;
    expect(bars.map((bar) => bar.date)).toEqual([
      "2026-11-20",
      "2026-11-23",
      "2026-11-24",
    ]);
    expect(bars[0]).toMatchObject({ open: 471, close: 471 });
    expect(bars[0]?.volume).toBeGreaterThan(0);
    await read();
    expect(pricesCalls()).toBe(2);
    expect((await storedOf("AAPL")).bars).toEqual(["2026-11-20"]);
  });

  it("deny a symbol that the source does not know", async () => {
    expect(await call("get_bars", { symbols: ["ZZZZ"] })).toMatchObject({
      status: 404,
      body: { error: { code: "unknown_symbol" } },
    });
  });

  it("deny at once, naming the symbol, when the source answers with prices the server cannot use, instead of reporting that the source did not answer", async () => {
    setMarket({ noPrices: ["OLDCO"] });
    expect(await call("get_bars", { symbols: ["OLDCO"] })).toMatchObject({
      status: 404,
      body: { error: { code: "unusable_prices" } },
    });
  });

  it("store what the book needs on a read of dividends, and do not fetch again on every call when the company's first close is after the date from which the book needs it", async () => {
    // The new company of a spin-off can start trading days after the spin-off.
    await filledOn("SNDK", "2026-09-28");
    const read = () =>
      call("get_dividends", { symbols: ["SNDK"], from: "2026-09-28" });
    expect((await read()).status).toBe(200);
    await read();
    expect(pricesCalls()).toBe(1);
    expect((await storedOf("SNDK")).bars[0]).toBe("2026-10-01");
  });

  it("deny a read of dividends when the source fails and nothing is stored, and answer with what is stored and the failure otherwise", async () => {
    setMarket({ failing: ["AAPL"] });
    expect(await call("get_dividends", { symbols: ["AAPL"] })).toMatchObject({
      status: 502,
      body: { error: { code: "source_unavailable" } },
    });

    await filledOn("AAPL", "2026-11-20");
    setMarket({
      closes: { AAPL: closesFrom("2026-11-02", "2026-11-24") },
      dividends: { AAPL: [{ exDate: "2026-11-23", amount: 0.26 }] },
    });
    await call("get_dividends", { symbols: ["AAPL"], from: "2026-11-20" });
    setMarket({ failing: ["AAPL"] });
    clock = new Date("2026-11-25T22:00:00Z");
    const stale = await call("get_dividends", {
      symbols: ["AAPL"],
      from: "2026-11-20",
    });
    expect(stale).toMatchObject({
      status: 200,
      body: {
        dividends: [{ symbol: "AAPL", exDate: "2026-11-23", amount: 0.26 }],
        fetchFailures: [{ symbol: "AAPL", failed: "prices" }],
      },
    });
  });

  it("answer the symbols the source gave and name the others, and deny only when it gave none, even when a stock's closes are stored", async () => {
    await filledOn("AAPL", "2026-11-20");
    await seed.closes(db, "AAPL", [["2026-11-20", 100]]);
    setMarket({
      failing: ["AAPL"],
      closes: { SNDK: closesFrom("2026-10-01", "2026-11-24") },
    });
    const partly = await call("get_bars", {
      symbols: ["AAPL", "SNDK"],
      tradingDays: 2,
    });
    expect(partly).toMatchObject({
      status: 200,
      body: {
        bars: { AAPL: [] },
        fetchFailures: [{ symbol: "AAPL", failed: "prices" }],
      },
    });
    expect(barDates(partly.body, "SNDK")).toEqual(["2026-11-23", "2026-11-24"]);
    expect(await call("get_bars", { symbols: ["AAPL"] })).toMatchObject({
      status: 502,
      body: { error: { code: "source_unavailable" } },
    });
  });
});

describe("a first session on an empty database", () => {
  it("opens, and reads prices with only the data it fetches itself", async () => {
    clock = new Date("2026-06-01T12:00:00Z");
    const seeded = db;
    const bare = await createTestDb();
    db = bare;
    try {
      setMarket({
        closes: {
          "^GSPC": closesFrom("2026-05-26", "2026-11-24"),
          AAPL: closesFrom("2026-05-26", "2026-11-24"),
        },
      });
      const opened = await call("open_team_session", { roster: ROSTER });
      expect(opened.status).toBe(200);
      const teamSessionId = z
        .object({ teamSession: z.object({ id: z.string() }) })
        .parse(opened.body).teamSession.id;
      const bars = await call(
        "get_bars",
        { symbols: ["AAPL"], tradingDays: 1 },
        teamSessionId,
      );
      expect(barDates(bars.body, "AAPL")).toEqual(["2026-05-29"]);
    } finally {
      db = seeded;
      await bare.close();
    }
  });
});
