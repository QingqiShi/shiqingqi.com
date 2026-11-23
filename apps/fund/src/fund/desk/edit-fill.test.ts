import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { cashEntries, fills, journalEntries, orders } from "../fund-schema.ts";
import { derivePortfolio } from "../ledger/derive-portfolio.ts";
import { loadLedger } from "../ledger/load-ledger.ts";
import { seed } from "../testing/seed.ts";
import { getTradeLog } from "../trading/get-trade-log.ts";
import type { Order } from "../types.ts";
import { changeFillToNoFill } from "./change-fill-to-no-fill.ts";
import { editFill } from "./edit-fill.ts";
import { recordFill } from "./record-fill.ts";
import { recordNoFill } from "./record-no-fill.ts";

let db: TestDb;
let meetingId: string;
/** AAPL, buy 10 at a limit of $190, live from Monday 1 to Friday 5 June 2026. */
let buy: Order;
const NOW = new Date("2026-08-03T21:00:00Z");

beforeEach(async () => {
  db = await createTestDb();
  await seed.instruments(db);
  meetingId = (await seed.meeting(db, "2026-06-01")).id;
  await db.insert(cashEntries).values({
    date: "2026-05-29",
    kind: "deposit",
    amountUsd: 20000,
    dedupeKey: "deposit",
    note: "The starting capital of the test fund.",
  });
  buy = await seed.order(db, {
    meetingId,
    symbol: "AAPL",
    side: "buy",
    quantity: 10,
    limitPrice: 190,
    placedFor: "2026-06-01",
    validUntil: "2026-06-05",
  });
});

afterEach(async () => {
  await db.close();
});

const book = async () =>
  derivePortfolio({ ...(await loadLedger(db)), asOf: "2026-08-03" });

const orderNow = async () =>
  (await db.select().from(orders).where(eq(orders.id, buy.id)))[0];

const linesOfBuy = async () =>
  (await getTradeLog(db)).filter((entry) => entry.orderId === buy.id);

const fillBuy = async (filledOn = "2026-06-03", quantity = 10) =>
  (
    await recordFill(db, {
      orderId: buy.id,
      quantity,
      price: 189,
      fee: 1,
      filledOn,
      now: NOW,
    })
  ).fillId;

describe("editFill", () => {
  it("changes the fill and its one journal line in place, and the book follows", async () => {
    const fillId = await fillBuy();
    const [line] = await linesOfBuy();

    await editFill(db, {
      fillId,
      quantity: 6,
      price: 188.5,
      fee: 1.5,
      filledOn: "2026-06-04",
      now: NOW,
    });

    expect(await db.select().from(fills)).toMatchObject([
      {
        id: fillId,
        quantity: 6,
        price: 188.5,
        fee: 1.5,
        filledOn: "2026-06-04",
      },
    ]);
    expect((await book()).positions).toMatchObject([
      { symbol: "AAPL", quantity: 6, cost: 1132.5 },
    ]);
    expect((await book()).cash).toBe(20000 - 1132.5);
    const lines = await linesOfBuy();
    expect(lines).toMatchObject([
      { id: line.id, kind: "filled", date: "2026-06-04", fee: 1.5 },
    ]);
    expect(lines[0].summary).not.toBe(line.summary);
    expect(await orderNow()).toMatchObject({
      status: "filled",
      checkedThrough: "2026-06-04",
    });
  });

  it("is refused when a later sale would no longer fit, and changes nothing", async () => {
    const fillId = await fillBuy();
    const sell = await seed.order(db, {
      meetingId,
      symbol: "AAPL",
      side: "sell",
      quantity: 10,
      limitPrice: 200,
      placedFor: "2026-07-06",
      validUntil: "2026-07-06",
    });
    await recordFill(db, {
      orderId: sell.id,
      quantity: 10,
      price: 200,
      fee: 1,
      filledOn: "2026-07-06",
      now: NOW,
    });
    const before = await book();

    const edit = editFill(db, {
      fillId,
      quantity: 4,
      price: 189,
      fee: 1,
      filledOn: "2026-06-03",
      now: NOW,
    });
    await expect(edit).rejects.toMatchObject({ status: 409 });
    await expect(edit).rejects.toThrow("could then sell only 4 AAPL");
    expect(await book()).toEqual(before);
  });
});

describe("a fill on a day recorded as not filled", () => {
  it("takes the place of that answer on an order that expired: the order is filled and no line says it did not fill", async () => {
    await recordNoFill(db, {
      orderId: buy.id,
      through: "2026-06-05",
      now: NOW,
    });
    expect(await orderNow()).toMatchObject({ status: "expired" });

    await fillBuy("2026-06-03");

    expect(await orderNow()).toMatchObject({
      status: "filled",
      checkedThrough: "2026-06-03",
    });
    expect((await linesOfBuy()).map((line) => line.kind)).toEqual(["filled"]);
    expect((await book()).positions).toMatchObject([
      { symbol: "AAPL", quantity: 10 },
    ]);
  });

  it("changes back to not filled: the fill and its line go, and the order expires on the owner's answer", async () => {
    await recordNoFill(db, {
      orderId: buy.id,
      through: "2026-06-02",
      now: NOW,
    });
    const fillId = await fillBuy("2026-06-03");

    await changeFillToNoFill(db, { fillId, now: NOW });

    expect(await db.select().from(fills)).toEqual([]);
    expect((await book()).positions).toEqual([]);
    expect(await orderNow()).toMatchObject({
      status: "expired",
      checkedThrough: "2026-06-05",
    });
    const kinds = await db
      .select({ kind: journalEntries.kind, date: journalEntries.date })
      .from(journalEntries)
      .where(eq(journalEntries.orderId, buy.id));
    expect(kinds).toEqual(
      expect.arrayContaining([
        { kind: "not_filled", date: "2026-06-02" },
        { kind: "expired", date: "2026-06-05" },
      ]),
    );
    expect(kinds).toHaveLength(2);
  });

  it("on an order that the PM cancelled: a fill is taken up to the day that cancelled it, and changed back it ends cancelled", async () => {
    const cancelling = await seed.meeting(db, "2026-06-03");
    await db
      .update(orders)
      .set({
        status: "cancelled",
        cancelInMeetingId: cancelling.id,
        cancelReason: "The thesis changed.",
      })
      .where(eq(orders.id, buy.id));

    await expect(fillBuy("2026-06-04")).rejects.toMatchObject({ status: 400 });
    const fillId = await fillBuy("2026-06-03");
    expect(await orderNow()).toMatchObject({ status: "filled" });

    await changeFillToNoFill(db, { fillId, now: NOW });

    expect((await book()).positions).toEqual([]);
    expect(await orderNow()).toMatchObject({
      status: "cancelled",
      checkedThrough: "2026-06-03",
      statusNote: "The thesis changed.",
    });
  });
});
