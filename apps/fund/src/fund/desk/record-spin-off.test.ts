import { eq, inArray } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { getBook } from "../book/get-book.ts";
import {
  confirmedSplits,
  instruments,
  tradeLogEntries,
} from "../fund-schema.ts";
import { derivePortfolio } from "../ledger/derive-portfolio.ts";
import { loadLedger } from "../ledger/load-ledger.ts";
import { loadUnconfirmedSplits } from "../ledger/load-unconfirmed-splits.ts";
import { loadWaitingDividends } from "../ledger/load-waiting-dividends.ts";
import nvdaPriceHistory from "../market/fixtures/nvda-price-history.json";
import { getInstruments } from "../market/get-instruments.ts";
import { refreshMarketData } from "../market/refresh-market-data.ts";
import type { MarketProvider, PriceHistory } from "../market/types.ts";
import { checkOrder } from "../orders/check-order.ts";
import { closeTeamSession } from "../team-sessions/close-team-session.ts";
import { openTeamSession } from "../team-sessions/open-team-session.ts";
import { fakeMarketProvider } from "../testing/fake-market-provider.ts";
import { PM, readyFund, RISK, ROSTER } from "../testing/ready-fund.ts";
import { seed } from "../testing/seed.ts";
import { setNewYorkClock } from "../testing/set-new-york-clock.ts";
import { proposeOrder } from "../trading/propose-order.ts";
import { signOff } from "../trading/sign-off.ts";
import { BENCHMARK_SYMBOL } from "../trading-terms.ts";
import { loadDesk } from "../views/load-desk.ts";
import { loadFundState } from "../views/load-fund-state.ts";
import { loadPortfolio } from "../views/load-portfolio.ts";
import { editSpinOff } from "./edit-spin-off.ts";
import { entryKey } from "./entry-key.ts";
import { recordFill } from "./record-fill.ts";
import { recordSpinOff } from "./record-spin-off.ts";
import { removeSpinOff } from "./remove-spin-off.ts";

let db: TestDb;
let teamSessionId: string;
const NOW = new Date("2026-06-26T22:00:00Z");
const SPIN_OFF_DAY = "2026-06-22";
const TRADING_DAYS = [
  "2026-06-01",
  "2026-06-12",
  "2026-06-15",
  "2026-06-18",
  "2026-06-22",
  "2026-06-23",
  "2026-06-26",
];

const empty: PriceHistory = {
  ...nvdaPriceHistory,
  bars: [],
  dividends: [],
  splits: [],
};

/** A market data source that knows SOLS by name and has the closes given. */
function fakeProvider({
  closes = {},
  fetched = [],
}: {
  closes?: Record<string, [string, number][]>;
  fetched?: string[];
} = {}): MarketProvider {
  return {
    source: "test",
    priceHistory: (symbol) => {
      fetched.push(symbol);
      return Promise.resolve({
        ...empty,
        bars: (closes[symbol] ?? []).map(([date, close]) => ({
          time: `${date}T14:30:00.000Z`,
          open: close,
          high: close,
          low: close,
          close,
          adjClose: close,
          volume: 1000,
        })),
      });
    },
    profile: (symbol) =>
      Promise.resolve(
        symbol === "SOLS"
          ? {
              name: "Solstice Advanced Materials",
              sector: "Materials",
              industry: "Specialty Chemicals",
            }
          : null,
      ),
    quotes: () => Promise.resolve([]),
  };
}

beforeEach(async () => {
  db = await createTestDb();
  await readyFund(db);
  teamSessionId = (await seed.teamSession(db, "2026-06-01")).id;
  await seed.closes(
    db,
    BENCHMARK_SYMBOL,
    TRADING_DAYS.map((date) => [date, 5000]),
  );
});

afterEach(async () => {
  vi.useRealTimers();
  await db.close();
});

async function buy(
  symbol: string,
  quantity: number,
  price: number,
  filledOn: string,
) {
  const order = await seed.order(db, {
    teamSessionId,
    symbol,
    side: "buy",
    quantity,
    limitPrice: price,
    placedFor: filledOn,
    validUntil: filledOn,
  });
  await recordFill(db, {
    orderId: order.id,
    quantity,
    price,
    fee: 0,
    filledOn,
    now: NOW,
  });
}

const spinOff = (
  input: Partial<Parameters<typeof recordSpinOff>[1]> = {},
  provider = fakeProvider(),
) =>
  recordSpinOff(db, {
    parentSymbol: "HON",
    date: SPIN_OFF_DAY,
    newSymbol: "SOLS",
    shares: 2,
    cashUsd: 12.34,
    provider,
    now: NOW,
    ...input,
  });

const positionOn = async (symbol: string, date: string) =>
  (await getBook(db, { date })).positions.find((p) => p.symbol === symbol);

describe("a spin-off of a stock held in two lots", () => {
  beforeEach(async () => {
    await buy("HON", 3, 200, "2026-06-01");
    await buy("HON", 5, 210, "2026-06-15");
    await seed.closes(db, "HON", [
      ["2026-06-18", 212],
      ["2026-06-22", 190],
      ["2026-06-23", 191],
    ]);
    await seed.split(db, {
      symbol: "HON",
      date: SPIN_OFF_DAY,
      numerator: 1061,
      denominator: 1000,
    });
  });

  it("gives the new shares the dates of the parent's lots, keeps the parent's shares, and moves a fraction of the cost", async () => {
    const before = await getBook(db, { date: "2026-06-23" });
    const parentCost = before.positions.find((p) => p.symbol === "HON")?.cost;
    expect(parentCost).toBe(1650);

    const recorded = await spinOff(
      {},
      fakeProvider({
        closes: {
          SOLS: [
            ["2026-06-22", 50],
            ["2026-06-23", 51],
          ],
        },
      }),
    );
    const received = 2 * 50 + 12.34;
    expect(recorded.costShare).toBeCloseTo(received / (received + 8 * 190), 9);

    const after = await getBook(db, { date: "2026-06-23" });
    const parent = after.positions.find((p) => p.symbol === "HON");
    const child = after.positions.find((p) => p.symbol === "SOLS");
    expect(parent?.quantity).toBe(8);
    expect(child).toMatchObject({
      quantity: 2,
      fromSpinOff: { parent: "HON", date: SPIN_OFF_DAY },
      lots: [
        { quantity: 1, openedOn: "2026-06-01", sellableOn: "2026-07-01" },
        { quantity: 1, openedOn: "2026-06-15", sellableOn: "2026-07-15" },
      ],
    });
    expect(after.cash).toBeCloseTo(before.cash + 12.34, 2);
    const fractionCost = 12.34 - after.realisedPnl;
    expect((parent?.cost ?? 0) + (child?.cost ?? 0) + fractionCost).toBeCloseTo(
      1650,
      1,
    );
    expect(fractionCost).toBeCloseTo(
      1650 * recorded.costShare * (12.34 / received),
      1,
    );

    // The market data's odd ratio was the spin-off, so it is answered with "no split".
    expect(await loadUnconfirmedSplits(db, { asOf: "2026-06-26" })).toEqual([]);
    expect(
      await db
        .select()
        .from(confirmedSplits)
        .where(eq(confirmedSplits.symbol, "HON")),
    ).toMatchObject([{ numerator: 1, denominator: 1 }]);
    expect(
      await db.select().from(instruments).where(eq(instruments.symbol, "SOLS")),
    ).toMatchObject([{ kind: "stock", name: "Solstice Advanced Materials" }]);
    expect(
      await db
        .select({ kind: tradeLogEntries.kind })
        .from(tradeLogEntries)
        .where(eq(tradeLogEntries.symbol, "SOLS")),
    ).toEqual([{ kind: "spin_off" }]);
  });

  it("is edited in place: the book holds the new shares and cash, and its one trade log entry states them", async () => {
    const before = await getBook(db, { date: "2026-06-23" });
    await spinOff({}, fakeProvider({ closes: { SOLS: [["2026-06-22", 50]] } }));
    const [line] = await db
      .select()
      .from(tradeLogEntries)
      .where(eq(tradeLogEntries.kind, "spin_off"));

    await editSpinOff(db, {
      parentSymbol: "HON",
      was: { parentSymbol: "HON", date: SPIN_OFF_DAY, newSymbol: "SOLS" },
      date: SPIN_OFF_DAY,
      newSymbol: "SOLS",
      shares: 3,
      cashUsd: 0,
      provider: fakeProvider({ closes: { SOLS: [["2026-06-22", 50]] } }),
      now: NOW,
    });

    const after = await getBook(db, { date: "2026-06-23" });
    expect(after.positions.find((p) => p.symbol === "SOLS")?.quantity).toBe(3);
    expect(after.positions.find((p) => p.symbol === "HON")?.quantity).toBe(8);
    const lines = await db
      .select()
      .from(tradeLogEntries)
      .where(eq(tradeLogEntries.kind, "spin_off"));
    expect(lines).toMatchObject([
      { id: line.id, entryKey: entryKey.spinOff("HON", SPIN_OFF_DAY, "SOLS") },
    ]);
    expect(lines[0].summary).not.toBe(line.summary);
    expect(lines[0].summary).toContain("3");
    expect(lines[0].summary).not.toContain("12.34");
    expect(after.cash).toBeCloseTo(before.cash, 2);
  });

  it("is deleted: its shares, its cash and its trade log entry leave the book, and the parent has all its cost again", async () => {
    const before = await getBook(db, { date: "2026-06-23" });
    await spinOff({}, fakeProvider({ closes: { SOLS: [["2026-06-22", 50]] } }));

    await removeSpinOff(db, {
      parentSymbol: "HON",
      date: SPIN_OFF_DAY,
      newSymbol: "SOLS",
      now: NOW,
    });

    const after = await getBook(db, { date: "2026-06-23" });
    expect(after.positions).toMatchObject([
      { symbol: "HON", quantity: 8, cost: 1650 },
    ]);
    expect(after.positions).toHaveLength(1);
    expect(after.cash).toBe(before.cash);
    expect(
      await db
        .select()
        .from(tradeLogEntries)
        .where(inArray(tradeLogEntries.kind, ["spin_off", "split"])),
    ).toEqual([]);
    expect(
      await loadUnconfirmedSplits(db, { asOf: "2026-06-23" }),
    ).toMatchObject([{ symbol: "HON", date: SPIN_OFF_DAY }]);
  });

  it("denies a second record of the same spin-off", async () => {
    await spinOff();
    await expect(spinOff()).rejects.toMatchObject({ status: 409 });
  });

  it("records at zero cost when no close of the new company is stored, and the pages still load", async () => {
    const recorded = await spinOff();
    expect(recorded.costShare).toBe(0);
    const child = await positionOn("SOLS", "2026-06-26");
    expect(child).toMatchObject({
      quantity: 2,
      cost: 0,
      price: null,
      marketValue: 0,
    });
    expect((await positionOn("HON", "2026-06-26"))?.cost).toBe(1650);
    await getBook(db, { date: "2026-06-26", history: true });
    const state = await loadFundState(db, { today: "2026-06-26" });
    const portfolio = await loadPortfolio(db, state);
    expect(portfolio.positions.find((p) => p.symbol === "SOLS")).toMatchObject({
      lastText: "—",
      fromSpinOff: { parent: "HON" },
    });
    await loadDesk(db, { provider: fakeMarketProvider() });

    await seed.closes(db, "SOLS", [["2026-06-22", 50]]);
    const priced = await positionOn("SOLS", "2026-06-26");
    expect(priced?.cost).toBeGreaterThan(0);
    expect((await positionOn("HON", "2026-06-26"))?.cost).toBeLessThan(1650);
  });

  it("lists a later dividend and a later split of the new company as waiting on the Desk", async () => {
    await spinOff();
    await seed.dividend(
      db,
      { symbol: "SOLS", exDate: "2026-06-24", amount: 0.5 },
      new Date("2026-06-24T22:00:00Z"),
    );
    await seed.split(db, {
      symbol: "SOLS",
      date: "2026-06-25",
      numerator: 2,
      denominator: 1,
    });
    expect(
      await loadWaitingDividends(db, { asOf: "2026-06-26" }),
    ).toMatchObject([{ symbol: "SOLS", shares: 2, gross: 1 }]);
    expect(
      await loadUnconfirmedSplits(db, { asOf: "2026-06-26" }),
    ).toMatchObject([{ symbol: "SOLS", sharesBefore: 2, sharesAfter: 4 }]);
  });

  it("accepts a buy of the new company like a buy of any other stock", async () => {
    await spinOff();
    const ledger = await loadLedger(db);
    expect(
      checkOrder(
        {
          symbol: "SOLS",
          side: "buy",
          quantity: 1,
          limitPrice: 50,
          placedFor: "2026-06-29",
          validUntil: "2026-06-29",
        },
        {
          cash: 10_000,
          positions: derivePortfolio({ ...ledger, asOf: "2026-06-29" })
            .positions,
          instruments: await getInstruments(db),
          orders: [],
        },
      ),
    ).toMatchObject({ ok: true });
  });

  it("sells the new shares of a parent lot that is past its minimum holding period, and denies the shares of a younger lot", async () => {
    await spinOff(
      {},
      fakeProvider({
        closes: {
          SOLS: [
            ["2026-06-22", 50],
            ["2026-07-02", 52],
          ],
        },
      }),
    );
    setNewYorkClock("2026-07-06");
    const teamSession = (
      await openTeamSession(db, {
        roster: ROSTER,
      })
    ).teamSession.id;
    const sell = (quantity: number) =>
      proposeOrder(db, {
        pm: PM,
        teamSessionId: teamSession,
        symbol: "SOLS",
        side: "sell",
        quantity,
        limitPrice: 52,
        validUntil: "2026-07-06",
        unfilledPlan: "Try again tomorrow.",
        rationale: "No reason to keep the spin-off.",
        provider: fakeMarketProvider(),
      });
    await expect(sell(2)).rejects.toMatchObject({ code: "hard_rule" });
    const order = await sell(1);
    await signOff(db, {
      risk: RISK,
      teamSessionId: teamSession,
      orderId: order.id,
      verdict: "approve",
      note: "Fine.",
    });
    await closeTeamSession(db, teamSession, { minutes: "Sell SOLS." });
    await recordFill(db, {
      orderId: order.id,
      quantity: 1,
      price: 52,
      fee: 1,
      filledOn: "2026-07-06",
      now: new Date("2026-07-06T22:00:00Z"),
    });
    expect((await positionOn("SOLS", "2026-07-07"))?.lots).toMatchObject([
      { quantity: 1, openedOn: "2026-06-15" },
    ]);

    const late = await seed.order(db, {
      teamSessionId: teamSession,
      symbol: "SOLS",
      side: "sell",
      quantity: 1,
      limitPrice: 52,
      placedFor: "2026-07-08",
      validUntil: "2026-07-08",
    });
    await expect(
      recordFill(db, {
        orderId: late.id,
        quantity: 1,
        price: 52,
        fee: 1,
        filledOn: "2026-07-08",
        now: new Date("2026-07-08T22:00:00Z"),
      }),
    ).rejects.toThrow(/could sell only 0 shares of SOLS/);

    await expect(
      removeSpinOff(db, {
        parentSymbol: "HON",
        date: SPIN_OFF_DAY,
        newSymbol: "SOLS",
        now: new Date("2026-07-08T22:00:00Z"),
      }),
    ).rejects.toMatchObject({ status: 409 });
    expect((await positionOn("SOLS", "2026-07-07"))?.quantity).toBe(1);
  });
});

it("lets the fund buy more of a new company", async () => {
  await buy("WDC", 3, 100, "2026-06-01");
  await seed.closes(db, "WDC", [["2026-06-22", 90]]);
  await seed.closes(db, "SNDK", [
    ["2026-06-22", 40],
    ["2026-06-26", 41],
  ]);
  await recordSpinOff(db, {
    parentSymbol: "WDC",
    date: SPIN_OFF_DAY,
    newSymbol: "SNDK",
    shares: 1,
    cashUsd: 0,
    provider: fakeProvider(),
    now: NOW,
  });
  setNewYorkClock("2026-06-29");
  const teamSession = (
    await openTeamSession(db, {
      roster: ROSTER,
    })
  ).teamSession.id;
  await expect(
    proposeOrder(db, {
      pm: PM,
      teamSessionId: teamSession,
      symbol: "SNDK",
      side: "buy",
      quantity: 2,
      limitPrice: 40,
      validUntil: "2026-06-29",
      unfilledPlan: "Look again.",
      rationale: "Add to the spin-off.",
      provider: fakeMarketProvider(),
    }),
  ).resolves.toMatchObject({ status: "proposed" });
});

it("refreshes the new company with the rest of the holdings", async () => {
  await buy("HON", 4, 200, "2026-06-01");
  await seed.closes(db, "HON", [["2026-06-22", 190]]);
  await spinOff({ shares: 1, cashUsd: 0 });
  const fetched: string[] = [];
  await refreshMarketData(db, {
    now: NOW,
    provider: fakeProvider({ fetched }),
  });
  expect(fetched).toContain("SOLS");
});
