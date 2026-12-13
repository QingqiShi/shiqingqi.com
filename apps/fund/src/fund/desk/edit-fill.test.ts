import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { cashEntries, fills, tradeLogEntries, orders } from "../fund-schema.ts";
import { derivePortfolio } from "../ledger/derive-portfolio.ts";
import { loadLedger } from "../ledger/load-ledger.ts";
import { seed } from "../testing/seed.ts";
import { getTradeLog } from "../trading/get-trade-log.ts";
import type { Order } from "../types.ts";
import { editFill } from "./edit-fill.ts";
import { recordFill } from "./record-fill.ts";
import { removeFill } from "./remove-fill.ts";

let db: TestDb;
let teamSessionId: string;
/** AAPL, buy 10 at a limit of $190, open from Monday 1 to Friday 5 June 2026. */
let buy: Order;
const NOW = new Date("2026-08-03T21:00:00Z");

beforeEach(async () => {
  db = await createTestDb();
  await seed.instruments(db);
  teamSessionId = (await seed.teamSession(db, "2026-06-01")).id;
  await db.insert(cashEntries).values({
    date: "2026-05-29",
    kind: "deposit",
    amountUsd: 20000,
    dedupeKey: "deposit",
    note: "The starting capital of the test fund.",
  });
  buy = await seed.order(db, {
    teamSessionId,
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
  it("changes the fill and its trade log entry in place, the book follows the change, and a smaller fill leaves the rest of the order open", async () => {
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
    expect(lines.filter((entry) => entry.kind === "filled")).toMatchObject([
      { id: line.id, date: "2026-06-04", fee: 1.5 },
    ]);
    expect(lines.find((entry) => entry.id === line.id)?.summary).not.toBe(
      line.summary,
    );
    expect(lines.filter((entry) => entry.kind === "expired")).toMatchObject([
      { date: "2026-06-05" },
    ]);
    expect(await orderNow()).toMatchObject({
      status: "open",
      resolvedAt: null,
    });
  });

  it("is denied when a later sale would no longer be possible, and changes nothing", async () => {
    const fillId = await fillBuy();
    const sell = await seed.order(db, {
      teamSessionId,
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
    await expect(edit).rejects.toThrow("could then sell only 4 shares of AAPL");
    expect(await book()).toEqual(before);
  });
});

describe("a late fill", () => {
  it("fills an order that an earlier version stored as expired, and deletes its `expired` trade log entry", async () => {
    // Only orders that the risk officer approved were stored as expired.
    await db
      .update(orders)
      .set({
        status: "expired",
        resolvedAt: NOW,
        signedBy: "risk",
        signoffVerdict: "approve",
      })
      .where(eq(orders.id, buy.id));
    await db.insert(tradeLogEntries).values({
      date: "2026-06-05",
      symbol: "AAPL",
      kind: "expired",
      orderId: buy.id,
      summary: "Expired unfilled on 2026-06-05.",
      rationale: "",
    });

    await fillBuy("2026-06-03", 4);
    expect(await orderNow()).toMatchObject({ status: "expired" });
    await fillBuy("2026-06-04", 6);

    expect(await orderNow()).toMatchObject({ status: "filled" });
    expect((await linesOfBuy()).map((line) => line.kind)).toEqual([
      "filled",
      "filled",
    ]);
    expect((await book()).positions).toMatchObject([
      { symbol: "AAPL", quantity: 10 },
    ]);
  });

  it("on an order that the PM cancelled: a fill is accepted up to the cancel date, and when it is removed the order is cancelled again", async () => {
    const cancelling = await seed.teamSession(db, "2026-06-03");
    await db
      .update(orders)
      .set({
        status: "cancelled",
        cancelInTeamSessionId: cancelling.id,
        cancelReason: "The thesis changed.",
      })
      .where(eq(orders.id, buy.id));

    await expect(fillBuy("2026-06-04")).rejects.toMatchObject({ status: 400 });
    const fillId = await fillBuy("2026-06-03");
    expect(await orderNow()).toMatchObject({ status: "filled" });

    await removeFill(db, { fillId, now: NOW });

    expect((await book()).positions).toEqual([]);
    expect(await orderNow()).toMatchObject({
      status: "cancelled",
      statusNote: "The thesis changed.",
    });
  });
});
