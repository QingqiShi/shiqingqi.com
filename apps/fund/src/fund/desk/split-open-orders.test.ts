import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { getBook } from "../book/get-book.ts";
import { cashEntries, fills, tradeLogEntries } from "../fund-schema.ts";
import { loadUnconfirmedSplits } from "../ledger/load-unconfirmed-splits.ts";
import { getInstruments } from "../market/get-instruments.ts";
import { checkOrder } from "../orders/check-order.ts";
import { loadOrderBook } from "../orders/load-order-book.ts";
import { PM, readyFund } from "../testing/ready-fund.ts";
import { seed } from "../testing/seed.ts";
import { cancelOrder } from "../trading/cancel-order.ts";
import { getOrders } from "../trading/get-orders.ts";
import { getTradeLog } from "../trading/get-trade-log.ts";
import { BENCHMARK_SYMBOL } from "../trading-terms.ts";
import { loadLateFills } from "../views/load-fill-edits.ts";
import { recordFill } from "./record-fill.ts";
import { recordSplit } from "./record-split.ts";
import { removeSplit } from "./remove-split.ts";

let db: TestDb;
let teamSessionId: string;
const NOW = new Date("2026-06-15T20:00:00Z");
const SPLIT_DAY = "2026-06-10";
const TRADING_DAYS = ["2026-06-08", "2026-06-09", "2026-06-10", "2026-06-11"];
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

describe("a buy proposed before a split and partly filled before it", () => {
  async function partFilled(
    { numerator, denominator }: { numerator: number; denominator: number },
    {
      quantity,
      limit,
      before,
    }: { quantity: number; limit: number; before: number },
  ) {
    await closesAround("MSFT", limit, (limit * denominator) / numerator);
    const order = await seed.order(db, {
      teamSessionId,
      symbol: "MSFT",
      side: "buy",
      quantity,
      limitPrice: limit,
      placedFor: "2026-06-08",
      validUntil: "2026-06-19",
    });
    await recordFill(db, {
      orderId: order.id,
      quantity: before,
      price: limit,
      fee: 0,
      filledOn: "2026-06-09",
      now: NOW,
    });
    await seed.split(db, {
      symbol: "MSFT",
      date: SPLIT_DAY,
      numerator,
      denominator,
    });
    const [unconfirmed] = await loadUnconfirmedSplits(db, {
      asOf: "2026-06-12",
    });
    await confirm("MSFT", unconfirmed.cashUsd ?? 0);
    return order;
  }
  const asRead = async (id: string) =>
    (await getOrders(db, { symbol: "MSFT" }, { now: NOW })).find(
      (order) => order.id === id,
    );

  it.each([
    {
      split: [1, 10],
      quantity: 25,
      limit: 100,
      before: 5,
      open: 2,
      limitAfter: 1000,
      sharesAfter: 2,
    },
    {
      split: [1, 3],
      quantity: 97,
      limit: 30,
      before: 13,
      open: 28,
      limitAfter: 90,
      sharesAfter: 32,
    },
    {
      split: [3, 2],
      quantity: 5,
      limit: 150,
      before: 1,
      open: 6,
      limitAfter: 100,
      sharesAfter: 7,
    },
    {
      split: [2, 1],
      quantity: 10,
      limit: 100,
      before: 4,
      open: 12,
      limitAfter: 50,
      sharesAfter: 20,
    },
  ])(
    "leaves open the unfilled rest times the $split.0-for-$split.1 ratio, rounded down, and fills it",
    async ({
      split: [numerator, denominator],
      quantity,
      limit,
      before,
      open,
      limitAfter,
      sharesAfter,
    }) => {
      const order = await partFilled(
        { numerator, denominator },
        { quantity, limit, before },
      );
      const read = await asRead(order.id);
      expect(read).toMatchObject({
        status: "open",
        limitPrice: limitAfter,
        openQuantity: open,
      });
      expect(String(read?.quantity)).toMatch(/^\d+(\.\d{1,6})?$/);
      const form = (
        await loadLateFills(db, {
          today: "2026-06-12",
          orderIds: [order.id],
          instruments: await getInstruments(db),
        })
      ).get(order.id);
      expect(form?.open).toBe(open);
      const cashBefore = (await getBook(db, { date: "2026-06-12" })).cash;
      await recordFill(db, {
        orderId: order.id,
        quantity: open,
        price: limitAfter,
        fee: 0,
        filledOn: "2026-06-11",
        now: NOW,
      });
      expect((await asRead(order.id))?.status).toBe("filled");
      expect((await positionOn("MSFT", "2026-06-12"))?.quantity).toBe(
        sharesAfter,
      );
      expect((await getBook(db, { date: "2026-06-12" })).cash).toBeCloseTo(
        cashBefore - open * limitAfter,
        2,
      );
      const lines = await db
        .select()
        .from(tradeLogEntries)
        .where(eq(tradeLogEntries.orderId, order.id));
      for (const line of lines) {
        expect(`${line.summary}\n${line.rationale}`).not.toMatch(/\d\.\d{7,}/);
      }
    },
  );

  it("reads an order as filled when the split leaves nothing of it open, and as open again when the split is removed", async () => {
    const order = await partFilled(
      { numerator: 1, denominator: 10 },
      { quantity: 12, limit: 100, before: 5 },
    );
    const unfilled = await seed.order(db, {
      teamSessionId,
      symbol: "MSFT",
      side: "buy",
      quantity: 5,
      limitPrice: 100,
      placedFor: "2026-06-08",
      validUntil: "2026-06-19",
    });
    await removeSplit(db, { symbol: "MSFT", date: SPLIT_DAY, now: NOW });
    expect((await asRead(order.id))?.status).toBe("open");
    await confirm("MSFT", 0);
    expect((await asRead(order.id))?.status).toBe("filled");
    expect(
      (await getOrders(db, { status: ["open"] }, { now: NOW })).map(
        (o) => o.id,
      ),
    ).toEqual([unfilled.id]);
  });
});

it("counts only the whole shares still open on a partly filled sell against what the fund can sell after a split", async () => {
  await closesAround("MSFT", 30, 90);
  const bought = await seed.order(db, {
    teamSessionId,
    symbol: "MSFT",
    side: "buy",
    quantity: 18,
    limitPrice: 30,
    placedFor: "2026-06-01",
    validUntil: "2026-06-01",
  });
  await recordFill(db, {
    orderId: bought.id,
    quantity: 18,
    price: 30,
    fee: 0,
    filledOn: "2026-06-01",
    now: NOW,
  });
  // Moves the deposit and the buy to 1 May, so that by the sale the shares are past their 30-day minimum holding period.
  await db.update(cashEntries).set({ date: "2026-05-01" });
  await db.update(fills).set({ filledOn: "2026-05-01" });
  const sell = await seed.order(db, {
    teamSessionId,
    symbol: "MSFT",
    side: "sell",
    quantity: 14,
    limitPrice: 30,
    placedFor: "2026-06-08",
    validUntil: "2026-06-19",
  });
  await recordFill(db, {
    orderId: sell.id,
    quantity: 5,
    price: 30,
    fee: 0,
    filledOn: "2026-06-09",
    now: NOW,
  });
  await seed.split(db, {
    symbol: "MSFT",
    date: SPLIT_DAY,
    numerator: 1,
    denominator: 3,
  });
  const [unconfirmed] = await loadUnconfirmedSplits(db, { asOf: "2026-06-12" });
  await confirm("MSFT", unconfirmed.cashUsd ?? 0);

  const terms = {
    symbol: "MSFT",
    side: "sell" as const,
    limitPrice: 90,
    placedFor: "2026-06-11",
    validUntil: "2026-06-11",
  };
  const book = await loadOrderBook(db, {
    asOf: "2026-06-11",
    side: "sell",
    symbol: "MSFT",
  });
  expect(checkOrder({ ...terms, quantity: 1 }, book)).toEqual({ ok: true });
  expect(checkOrder({ ...terms, quantity: 2 }, book).ok).toBe(false);
});

it("leaves an order that was cancelled before a split as it was, both when the split is confirmed and when it is removed", async () => {
  await closesAround("MSFT", 100, 1000);
  const session = await seed.teamSession(db, "2026-06-09", "open");
  const order = await seed.order(db, {
    teamSessionId: session.id,
    symbol: "MSFT",
    side: "buy",
    quantity: 12,
    limitPrice: 100,
    placedFor: "2026-06-08",
    validUntil: "2026-06-19",
  });
  await recordFill(db, {
    orderId: order.id,
    quantity: 5,
    price: 100,
    fee: 0,
    filledOn: "2026-06-09",
    now: NOW,
  });
  await cancelOrder(db, {
    pm: PM,
    teamSessionId: session.id,
    orderId: order.id,
    reason: "Changed view.",
    now: new Date("2026-06-09T20:00:00Z"),
  });
  const asItStands = async () => ({
    order: (await getOrders(db, { symbol: "MSFT" }, { now: NOW })).find(
      (o) => o.id === order.id,
    ),
    lines: (await getTradeLog(db, { symbol: "MSFT" }, { now: NOW })).filter(
      (line) => line.orderId === order.id,
    ),
  });
  const before = await asItStands();
  expect(before.order).toMatchObject({
    status: "cancelled",
    cancelReason: "Changed view.",
    statusNote: "Changed view.",
  });

  await seed.split(db, {
    symbol: "MSFT",
    date: SPLIT_DAY,
    numerator: 1,
    denominator: 10,
  });
  await confirm("MSFT", 0);
  const afterSplit = await asItStands();
  expect(afterSplit.order).toMatchObject({
    status: "cancelled",
    cancelReason: "Changed view.",
    statusNote: "Changed view.",
  });
  expect(afterSplit.lines).toEqual(before.lines);

  await removeSplit(db, { symbol: "MSFT", date: SPLIT_DAY, now: NOW });
  expect(await asItStands()).toEqual(before);
});
