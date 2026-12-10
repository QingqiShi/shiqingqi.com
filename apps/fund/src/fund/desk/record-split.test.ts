import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { getBook } from "../book/get-book.ts";
import { getStatus } from "../book/get-status.ts";
import { cashEntries, fills, tradeLogEntries } from "../fund-schema.ts";
import { loadUnconfirmedSplits } from "../ledger/load-unconfirmed-splits.ts";
import { loadWaitingDividends } from "../ledger/load-waiting-dividends.ts";
import { openTeamSession } from "../team-sessions/open-team-session.ts";
import { fakeMarketProvider } from "../testing/fake-market-provider.ts";
import { PM, readyFund, ROSTER } from "../testing/ready-fund.ts";
import { seed } from "../testing/seed.ts";
import { getOrders } from "../trading/get-orders.ts";
import { proposeOrder } from "../trading/propose-order.ts";
import { BENCHMARK_SYMBOL } from "../trading-terms.ts";
import { editSplit } from "./edit-split.ts";
import { recordFill } from "./record-fill.ts";
import { recordSplit } from "./record-split.ts";
import { removeSplit } from "./remove-split.ts";

let db: TestDb;
let teamSessionId: string;
const NOW = new Date("2026-06-15T20:00:00Z");
const SPLIT_DAY = "2026-06-10";
const TRADING_DAYS = [
  "2026-06-01",
  "2026-06-02",
  "2026-06-03",
  "2026-06-04",
  "2026-06-05",
  "2026-06-08",
  "2026-06-09",
  "2026-06-10",
  "2026-06-11",
];
/** Fetched the evening before the split, so these closes are in the old units. */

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

/** Closes as traded: `before` up to the trading day before `SPLIT_DAY`, `after` from it. */
async function closesAround(symbol: string, before: number, after: number) {
  await seed.closes(
    db,
    symbol,
    TRADING_DAYS.filter((date) => date < SPLIT_DAY).map((date) => [
      date,
      before,
    ]),
  );
  await seed.closes(
    db,
    symbol,
    TRADING_DAYS.filter((date) => date >= SPLIT_DAY).map((date) => [
      date,
      after,
    ]),
  );
}

const confirm = (symbol: string, cashUsd: number) =>
  recordSplit(db, { symbol, date: SPLIT_DAY, cashUsd, now: NOW });

const positionOn = async (symbol: string, date: string) =>
  (await getBook(db, { date })).positions.find((p) => p.symbol === symbol);

describe("a forward split", () => {
  beforeEach(async () => {
    await buy("NVDA", 10, 200, "2026-06-01");
    await closesAround("NVDA", 200, 50);
    await seed.split(db, {
      symbol: "NVDA",
      date: SPLIT_DAY,
      numerator: 4,
      denominator: 1,
    });
  });

  it("keeps the old shares until the user confirms the split, and the value is continuous across its date", async () => {
    const before = await getBook(db, { date: "2026-06-12", history: true });
    expect(before.unconfirmedSplits).toEqual([
      expect.objectContaining({
        symbol: "NVDA",
        date: SPLIT_DAY,
        sharesBefore: 10,
        sharesAfter: 40,
        fractionalShares: 0,
        cashUsd: 0,
      }),
    ]);
    expect(before.positions[0]).toMatchObject({
      quantity: 10,
      cost: 2000,
      price: 50,
      marketValue: 2000,
      lots: [{ quantity: 10, costPerShare: 200, sellableOn: "2026-07-01" }],
    });
    expect(before.positions[0]?.unconfirmedSplitNote).toContain(
      "not been applied",
    );
    const navOn = (date: string) =>
      before.history?.find((point) => point.date === date)?.nav;
    expect(navOn("2026-06-10")).toBe(navOn("2026-06-09"));
    expect(navOn("2026-06-11")).toBe(navOn("2026-06-09"));
    expect((await positionOn("NVDA", SPLIT_DAY))?.marketValue).toBe(2000);

    await confirm("NVDA", 0);

    const after = await getBook(db, { date: "2026-06-12", history: true });
    expect(after.unconfirmedSplits).toEqual([]);
    expect(after.positions[0]).toMatchObject({
      quantity: 40,
      cost: 2000,
      marketValue: 2000,
      lots: [{ quantity: 40, costPerShare: 50, sellableOn: "2026-07-01" }],
    });
    expect(after.positions[0]?.unconfirmedSplitNote).toBeUndefined();
    expect(after.history).toEqual(before.history);
    // On the split's date the book has the new shares and the last close is in the old units.
    expect((await positionOn("NVDA", SPLIT_DAY))?.marketValue).toBe(2000);
    expect(await db.select().from(cashEntries)).toHaveLength(1);
  });

  it("replaces the user's answer in place: with no split at the broker the shares stay, and the one trade log entry says so", async () => {
    await confirm("NVDA", 0);
    const splitLines = () =>
      db
        .select()
        .from(tradeLogEntries)
        .where(eq(tradeLogEntries.kind, "split"));
    const [line] = await splitLines();

    await editSplit(db, {
      symbol: "NVDA",
      date: SPLIT_DAY,
      cashUsd: 0,
      notAtBroker: true,
      now: NOW,
    });

    expect(await positionOn("NVDA", "2026-06-12")).toMatchObject({
      quantity: 10,
    });
    expect(await loadUnconfirmedSplits(db, { asOf: "2026-06-12" })).toEqual([]);
    const lines = await splitLines();
    expect(lines).toMatchObject([{ id: line.id }]);
    expect(lines[0].summary).not.toBe(line.summary);

    await editSplit(db, {
      symbol: "NVDA",
      date: SPLIT_DAY,
      cashUsd: 0,
      now: NOW,
    });
    expect(await positionOn("NVDA", "2026-06-12")).toMatchObject({
      quantity: 40,
    });
    expect((await splitLines())[0].summary).toBe(line.summary);
  });

  it("lists the unconfirmed split for the agents before it is confirmed, and says so when a sell is denied", async () => {
    const opened = await openTeamSession(db, {
      roster: ROSTER,
      now: NOW,
    });
    expect(
      (await getStatus(db, { agent: PM, now: NOW })).unconfirmedSplits,
    ).toEqual([expect.objectContaining({ symbol: "NVDA", date: SPLIT_DAY })]);
    await expect(
      proposeOrder(db, {
        pm: PM,
        teamSessionId: opened.teamSession.id,
        symbol: "NVDA",
        side: "sell",
        quantity: 40,
        limitPrice: 55,
        validUntil: "2026-06-15",
        unfilledPlan: "Try again tomorrow.",
        rationale: "Take profit.",
        provider: fakeMarketProvider(),
        now: NOW,
      }),
    ).rejects.toThrow(/4-for-1 split of NVDA on 2026-06-10/);
  });

  it("values a lot bought after the split's date in new shares while the split is unconfirmed", async () => {
    await buy("NVDA", 5, 50, "2026-06-11");
    expect(await positionOn("NVDA", "2026-06-12")).toMatchObject({
      quantity: 15,
      marketValue: 45 * 50,
    });
    await confirm("NVDA", 0);
    expect(await positionOn("NVDA", "2026-06-12")).toMatchObject({
      quantity: 45,
      marketValue: 45 * 50,
    });
  });

  it("denies a sell fill dated after the split until the user confirms it", async () => {
    const sell = await seed.order(db, {
      teamSessionId,
      symbol: "NVDA",
      side: "sell",
      quantity: 10,
      limitPrice: 50,
      placedFor: "2026-06-11",
      validUntil: "2026-06-11",
    });
    await expect(
      recordFill(db, {
        orderId: sell.id,
        quantity: 10,
        price: 50,
        fee: 1,
        filledOn: "2026-06-11",
        now: NOW,
      }),
    ).rejects.toThrow(/waits for your confirmation/);
  });

  it("keeps the shares when the user says the broker shows no split, and stops the conversion", async () => {
    const cashBefore = (await getBook(db, { date: "2026-06-15" })).cash;
    await recordSplit(db, {
      symbol: "NVDA",
      date: SPLIT_DAY,
      cashUsd: 0,
      notAtBroker: true,
      now: NOW,
    });
    expect((await getBook(db, { date: "2026-06-15" })).cash).toBe(cashBefore);
    expect(await loadUnconfirmedSplits(db, { asOf: "2026-06-12" })).toEqual([]);
    const after = await positionOn("NVDA", "2026-06-12");
    expect(after).toMatchObject({ quantity: 10 });
    expect(after?.marketValue).toBeCloseTo(10 * (after?.price ?? 0), 2);

    await seed.dividend(db, {
      symbol: "NVDA",
      exDate: "2026-06-11",
      amount: 0.5,
    });
    expect(
      await loadWaitingDividends(db, { asOf: "2026-06-12" }),
    ).toMatchObject([{ symbol: "NVDA", shares: 10, gross: 5 }]);
  });

  it("denies a second confirmation", async () => {
    await confirm("NVDA", 0);
    await expect(confirm("NVDA", 0)).rejects.toMatchObject({ status: 409 });
  });

  it("splits a fill that the user records after the confirmation but dates before the split", async () => {
    const late = await seed.order(db, {
      teamSessionId,
      symbol: "NVDA",
      side: "buy",
      quantity: 5,
      limitPrice: 200,
      placedFor: "2026-06-03",
      validUntil: "2026-06-09",
    });
    await confirm("NVDA", 0);
    await recordFill(db, {
      orderId: late.id,
      quantity: 5,
      price: 200,
      fee: 0,
      filledOn: "2026-06-04",
      now: NOW,
    });
    expect(await positionOn("NVDA", "2026-06-12")).toMatchObject({
      quantity: 60,
      lots: [
        { openedOn: "2026-06-01", quantity: 40 },
        { openedOn: "2026-06-04", quantity: 20, costPerShare: 50 },
      ],
    });
  });
  describe("an order proposed before the split, partly filled before it, with the rest filled after", () => {
    const spanning = (side: "buy" | "sell", quantity: number, limit: number) =>
      seed.order(db, {
        teamSessionId,
        symbol: "NVDA",
        side,
        quantity,
        limitPrice: limit,
        placedFor: "2026-06-08",
        validUntil: "2026-06-19",
      });
    const fill = (
      orderId: string,
      quantity: number,
      price: number,
      filledOn: string,
    ) =>
      recordFill(db, { orderId, quantity, price, fee: 0, filledOn, now: NOW });
    const asRead = async (id: string) =>
      (await getOrders(db, { symbol: "NVDA" }, { now: NOW })).find(
        (order) => order.id === id,
      );

    it("reads a buy in the new shares once the user confirms the split, and fills the rest in new shares", async () => {
      const order = await spanning("buy", 8, 200);
      await fill(order.id, 2, 200, "2026-06-09");
      expect(await asRead(order.id)).toMatchObject({
        quantity: 8,
        limitPrice: 200,
        filledQuantity: 2,
      });

      await confirm("NVDA", 0);
      expect(await asRead(order.id)).toMatchObject({
        quantity: 32,
        limitPrice: 50,
        filledQuantity: 8,
        status: "open",
      });
      await expect(fill(order.id, 25, 50, "2026-06-11")).rejects.toMatchObject({
        status: 400,
      });
      await expect(fill(order.id, 24, 51, "2026-06-11")).rejects.toMatchObject({
        status: 400,
      });
      await fill(order.id, 24, 50, "2026-06-11");
      expect(await asRead(order.id)).toMatchObject({
        status: "filled",
        filledQuantity: 32,
      });
      expect((await positionOn("NVDA", "2026-06-12"))?.quantity).toBe(72);
    });

    it("reads a sell in the new shares once the user confirms the split, and fills the rest in new shares", async () => {
      // Moves the deposit and the buy to 1 May, so that by the sale the shares are past their 30-day minimum holding period.
      await db.update(cashEntries).set({ date: "2026-05-01" });
      await db.update(fills).set({ filledOn: "2026-05-01" });
      const order = await spanning("sell", 6, 210);
      await fill(order.id, 2, 210, "2026-06-09");
      await confirm("NVDA", 0);
      expect(await asRead(order.id)).toMatchObject({
        quantity: 24,
        limitPrice: 52.5,
        filledQuantity: 8,
      });
      await expect(fill(order.id, 16, 52, "2026-06-11")).rejects.toMatchObject({
        status: 400,
      });
      await fill(order.id, 16, 52.5, "2026-06-11");
      expect(await asRead(order.id)).toMatchObject({
        status: "filled",
        filledQuantity: 24,
      });
      expect((await positionOn("NVDA", "2026-06-12"))?.quantity).toBe(16);
    });
  });
});

describe("a reverse split", () => {
  it("joins three lots of 5 shares into 1 share, and pays cash for half a share as the user entered it", async () => {
    await buy("MSFT", 5, 100, "2026-06-01");
    await buy("MSFT", 5, 110, "2026-06-02");
    await buy("MSFT", 5, 120, "2026-06-03");
    await closesAround("MSFT", 112, 1120);
    await seed.split(db, {
      symbol: "MSFT",
      date: SPLIT_DAY,
      numerator: 1,
      denominator: 10,
    });
    expect(await loadUnconfirmedSplits(db, { asOf: "2026-06-12" })).toEqual([
      expect.objectContaining({
        sharesBefore: 15,
        sharesAfter: 1,
        fractionalShares: 0.5,
        cashUsd: 560,
      }),
    ]);

    await confirm("MSFT", 555);

    const book = await getBook(db, { date: "2026-06-12" });
    expect(book.positions).toEqual([
      expect.objectContaining({
        symbol: "MSFT",
        quantity: 1,
        cost: 1100,
        lots: [expect.objectContaining({ openedOn: "2026-06-01" })],
      }),
    ]);
    // The half share cost 550 of the 1650.
    expect(book.realisedPnl).toBe(5);
    expect(
      await db
        .select()
        .from(cashEntries)
        .where(eq(cashEntries.kind, "split_cash")),
    ).toEqual([expect.objectContaining({ date: SPLIT_DAY, amountUsd: 555 })]);
    expect(
      await db
        .select()
        .from(tradeLogEntries)
        .where(eq(tradeLogEntries.kind, "split")),
    ).toEqual([expect.objectContaining({ symbol: "MSFT", date: SPLIT_DAY })]);
  });

  it("ends a position that a reverse split leaves below one share", async () => {
    await buy("MSFT", 5, 100, "2026-06-01");
    await closesAround("MSFT", 100, 1000);
    await seed.split(db, {
      symbol: "MSFT",
      date: SPLIT_DAY,
      numerator: 1,
      denominator: 10,
    });
    await confirm("MSFT", 470);

    const book = await getBook(db, { date: "2026-06-12" });
    expect(book.positions).toEqual([]);
    expect(book.realisedPnl).toBe(-30);
    expect(
      await db
        .select()
        .from(cashEntries)
        .where(eq(cashEntries.kind, "split_cash")),
    ).toEqual([expect.objectContaining({ amountUsd: 470 })]);
  });
});

it("denies confirming a split of shares that the fund bought after the split", async () => {
  await seed.split(db, {
    symbol: "MSFT",
    date: "2026-06-05",
    numerator: 2,
    denominator: 1,
  });
  await buy("MSFT", 5, 100, "2026-06-08");
  expect(await loadUnconfirmedSplits(db, { asOf: "2026-06-12" })).toEqual([]);
  await expect(
    recordSplit(db, {
      symbol: "MSFT",
      date: "2026-06-05",
      cashUsd: 0,
      now: NOW,
    }),
  ).rejects.toMatchObject({ status: 404 });
});

it("enters a split that the market data does not show at the user's ratio, counts a later dividend on the new shares, and removes the split again", async () => {
  await buy("AAPL", 10, 200, "2026-06-01");
  await closesAround("AAPL", 200, 200);
  const enter = (symbol: string) =>
    recordSplit(db, {
      symbol,
      date: SPLIT_DAY,
      cashUsd: 0,
      ratio: { numerator: 2, denominator: 1 },
      language: "en",
      now: NOW,
    });
  await expect(enter("MSFT")).rejects.toMatchObject({ status: 409 });
  await enter("AAPL");
  expect((await positionOn("AAPL", "2026-06-12"))?.quantity).toBe(20);
  expect(
    await db
      .select()
      .from(tradeLogEntries)
      .where(eq(tradeLogEntries.kind, "split")),
  ).toEqual([expect.objectContaining({ symbol: "AAPL", date: SPLIT_DAY })]);
  await seed.dividend(db, {
    symbol: "AAPL",
    exDate: "2026-06-11",
    amount: 0.1,
  });
  expect(await loadWaitingDividends(db, { asOf: "2026-06-12" })).toMatchObject([
    { symbol: "AAPL", shares: 20, gross: 2 },
  ]);

  await removeSplit(db, { symbol: "AAPL", date: SPLIT_DAY, now: NOW });
  expect((await positionOn("AAPL", "2026-06-12"))?.quantity).toBe(10);
  expect(
    await db
      .select()
      .from(tradeLogEntries)
      .where(eq(tradeLogEntries.kind, "split")),
  ).toEqual([]);
});
