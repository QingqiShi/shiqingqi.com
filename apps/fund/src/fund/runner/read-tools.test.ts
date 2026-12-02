import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { addSessions } from "../market/add-sessions.ts";
import { upsertRoster } from "../seats/upsert-roster.ts";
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
  for (let date = first; date <= last; date = addSessions(date, 1)) {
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

async function call(tool: string, input: unknown, meetingId?: string) {
  const response = await handleRunnerRequest(
    new Request(`http://localhost/api/runner/${tool}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${SECRET}`,
        "Content-Type": "application/json",
        [RUNNER_HEADERS.seat]: tool === "open_meeting" ? "pm" : "analyst-tech",
        ...(meetingId === undefined
          ? {}
          : { [RUNNER_HEADERS.meeting]: meetingId }),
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
      // Listed later than the dates a seat asks for.
      SNDK: closesFrom("2026-10-01", "2026-11-24"),
    },
  });
});

afterEach(async () => {
  await db.close();
});

describe("the read tools", () => {
  it("fetch a symbol with nothing stored, and the same read the same day does not ask the source again", async () => {
    const first = await call("get_bars", { symbols: ["AAPL"], sessions: 5 });
    expect(first.status).toBe(200);
    expect(barDates(first.body, "AAPL")).toEqual([
      "2026-11-18",
      "2026-11-19",
      "2026-11-20",
      "2026-11-23",
      "2026-11-24",
    ]);
    expect(first.body).toMatchObject({
      coverage: { AAPL: { fetchedThrough: "2026-11-24" } },
    });
    expect(pricesCalls()).toBe(1);

    expect(
      (await call("get_bars", { symbols: ["AAPL"], sessions: 5 })).status,
    ).toBe(200);
    expect((await call("get_dividends", { symbols: ["AAPL"] })).status).toBe(
      200,
    );
    expect(pricesCalls()).toBe(1);
  });

  it("does not fetch again on every call for a company listed after the date asked for", async () => {
    const read = () =>
      call("get_bars", { symbols: ["SNDK"], from: "2026-01-02" });
    const first = await read();
    expect(barDates(first.body, "SNDK")[0]).toBe("2026-10-01");
    await read();
    expect(pricesCalls()).toBe(1);
  });

  it("refuses a symbol that is not an instrument of the fund", async () => {
    expect(await call("get_bars", { symbols: ["ZZZZ"] })).toMatchObject({
      status: 404,
      body: { error: { code: "unknown_symbol" } },
    });
    expect(pricesCalls()).toBe(0);
  });

  it("refuses when the source fails and nothing is stored, and answers with what is stored and the failure otherwise", async () => {
    setMarket({ failing: ["AAPL"] });
    expect(await call("get_bars", { symbols: ["AAPL"] })).toMatchObject({
      status: 502,
      body: { error: { code: "source_unavailable" } },
    });

    setMarket({ closes: { AAPL: closesFrom("2026-11-02", "2026-11-24") } });
    await call("get_bars", { symbols: ["AAPL"] });
    setMarket({ failing: ["AAPL"] });
    clock = new Date("2026-11-25T22:00:00Z");
    const stale = await call("get_bars", { symbols: ["AAPL"] });
    expect(stale.status).toBe(200);
    expect(barDates(stale.body, "AAPL").length).toBeGreaterThan(0);
    expect(stale.body).toMatchObject({
      fetchFailures: [{ symbol: "AAPL", failed: "prices" }],
    });
  });
});

describe("a first session on an empty database", () => {
  it("books the deposit at the last exchange rate before its date, and reads prices with only the data it fetches itself", async () => {
    clock = new Date("2026-06-01T12:00:00Z");
    const seeded = db;
    const bare = await createTestDb();
    db = bare;
    try {
      setMarket({
        closes: {
          "GBPUSD=X": closesFrom("2026-05-26", "2026-11-24"),
          "^GSPC": closesFrom("2026-05-26", "2026-11-24"),
          AAPL: closesFrom("2026-05-26", "2026-11-24"),
        },
      });
      const opened = await call("open_meeting", { roster: ROSTER });
      expect(opened).toMatchObject({
        status: 200,
        body: { deposit: { date: "2026-06-01", gbpUsd: 103 } },
      });
      const meetingId = z
        .object({ meeting: z.object({ id: z.string() }) })
        .parse(opened.body).meeting.id;
      const bars = await call(
        "get_bars",
        { symbols: ["AAPL"], sessions: 1 },
        meetingId,
      );
      expect(barDates(bars.body, "AAPL")).toEqual(["2026-05-29"]);
    } finally {
      db = seeded;
      await bare.close();
    }
  });
});
