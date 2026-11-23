import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { fills, journalEntries, orders } from "../fund-schema.ts";
import { seed } from "../testing/seed.ts";
import type { Order } from "../types.ts";
import { recordFill } from "./record-fill.ts";
import { recordNoFill } from "./record-no-fill.ts";

let db: TestDb;
let meetingId: string;
/** An AAPL buy of 10 shares at a limit of $199, from 2026-11-02 to 2026-11-04. */
let buy: Order;
/** After the sells of the test, so that no fill date is still to come. */
const AFTER_SELLS = new Date("2026-12-04T22:00:00Z");

beforeEach(async () => {
  db = await createTestDb();
  await seed.instruments(db);
  meetingId = (await seed.meeting(db, "2026-11-02")).id;
  buy = await seed.order(db, {
    meetingId,
    symbol: "AAPL",
    side: "buy",
    quantity: 10,
    limitPrice: 199,
    placedFor: "2026-11-02",
    validUntil: "2026-11-04",
  });
});

afterEach(async () => {
  await db.close();
});

const orderNow = async (id: string) =>
  (await db.select().from(orders).where(eq(orders.id, id)))[0];

const sellOrder = (placedFor: string, quantity: number) =>
  seed.order(db, {
    meetingId,
    symbol: "AAPL",
    side: "sell",
    quantity,
    limitPrice: 190,
    placedFor,
    validUntil: placedFor,
  });

describe("recordFill", () => {
  it("refuses a fill the order could not have had", async () => {
    const fill = (patch: Partial<Parameters<typeof recordFill>[1]>) =>
      recordFill(db, {
        orderId: buy.id,
        quantity: 10,
        price: 198,
        fee: 1,
        filledOn: "2026-11-02",
        ...patch,
      });
    await expect(fill({ quantity: 11 })).rejects.toMatchObject({ status: 400 });
    await expect(fill({ quantity: 2.5 })).rejects.toMatchObject({
      status: 400,
    });
    await expect(fill({ filledOn: "2026-11-05" })).rejects.toMatchObject({
      status: 400,
    });
    await expect(fill({ price: 199.5 })).rejects.toMatchObject({ status: 400 });
    expect(await db.select().from(fills)).toEqual([]);
  });

  it("ends the rest of a partial fill and keeps new shares locked for 30 days", async () => {
    await recordFill(db, {
      orderId: buy.id,
      quantity: 8,
      price: 198.5,
      fee: 1,
      filledOn: "2026-11-03",
    });
    const partial = await orderNow(buy.id);
    expect(partial).toMatchObject({
      status: "filled",
      checkedThrough: "2026-11-03",
    });
    expect(partial.statusNote).not.toBeNull();
    expect(await db.select().from(fills)).toEqual([
      expect.objectContaining({
        quantity: 8,
        price: 198.5,
        filledOn: "2026-11-03",
      }),
    ]);
    await expect(
      recordFill(db, {
        orderId: buy.id,
        quantity: 2,
        price: 198,
        fee: 1,
        filledOn: "2026-11-04",
      }),
    ).rejects.toMatchObject({ status: 409 });

    const early = await sellOrder("2026-12-02", 1);
    await expect(
      recordFill(db, {
        orderId: early.id,
        quantity: 1,
        price: 195,
        fee: 1,
        filledOn: early.placedFor,
        now: AFTER_SELLS,
      }),
    ).rejects.toMatchObject({ status: 409 });
    const unlocked = await sellOrder("2026-12-03", 8);
    await recordFill(db, {
      orderId: unlocked.id,
      quantity: 8,
      price: 195,
      fee: 1,
      filledOn: unlocked.placedFor,
      now: AFTER_SELLS,
    });
    const filled = await db
      .select()
      .from(journalEntries)
      .where(eq(journalEntries.kind, "filled"));
    expect(filled).toHaveLength(2);
  });
});

describe("recordNoFill", () => {
  it("refuses while the session it answers for still runs", async () => {
    // 11:00 in New York on the order's first day.
    await expect(
      recordNoFill(db, {
        orderId: buy.id,
        through: "2026-11-02",
        now: new Date("2026-11-02T16:00:00Z"),
      }),
    ).rejects.toMatchObject({ status: 409 });
    expect(await orderNow(buy.id)).toMatchObject({ checkedThrough: null });
  });

  it("keeps the order open until its last session, then expires it with its plan", async () => {
    await expect(
      recordNoFill(db, { orderId: buy.id, through: "2026-11-01" }),
    ).rejects.toMatchObject({ status: 400 });
    await recordNoFill(db, { orderId: buy.id, through: "2026-11-02" });
    expect(await orderNow(buy.id)).toMatchObject({
      status: "open",
      checkedThrough: "2026-11-02",
    });
    await recordNoFill(db, {
      orderId: buy.id,
      through: "2026-11-09",
      language: "en",
    });
    expect(await orderNow(buy.id)).toMatchObject({
      status: "expired",
      checkedThrough: "2026-11-04",
    });
    const entries = await db
      .select()
      .from(journalEntries)
      .where(eq(journalEntries.orderId, buy.id));
    expect(entries.map((e) => e.kind).sort()).toEqual([
      "expired",
      "not_filled",
    ]);
    expect(entries.find((e) => e.kind === "expired")?.rationale).toContain(
      "Let it lapse and look again.",
    );
  });
});
