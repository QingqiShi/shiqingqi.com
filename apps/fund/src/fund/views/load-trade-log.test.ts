import { afterEach, beforeEach, expect, it } from "vitest";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { orderNotes, tradeLogEntries } from "../fund-schema.ts";
import { seed } from "../testing/seed.ts";
import { loadTradeLog } from "./load-trade-log.ts";

let db: TestDb;

beforeEach(async () => {
  db = await createTestDb();
  await seed.instruments(db);
  const teamSessionId = (await seed.teamSession(db, "2026-06-01")).id;
  for (const day of [1, 2, 3, 4]) {
    const order = await seed.order(db, {
      teamSessionId,
      symbol: "AAPL",
      side: "buy",
      quantity: day,
      limitPrice: 190,
      placedFor: `2026-06-0${String(day)}`,
      // Past its last day, so the log adds a line that says it expired.
      validUntil: `2026-06-0${String(day + 1)}`,
    });
    await db.insert(tradeLogEntries).values({
      teamSessionId,
      date: order.placedFor,
      symbol: order.symbol,
      kind: "buy",
      orderId: order.id,
      summary: "Buy",
      rationale: "",
    });
    await db.insert(orderNotes).values({
      orderId: order.id,
      body: "A note",
      createdAt: new Date(`2026-06-0${String(day)}T20:00:00Z`),
    });
  }
});

afterEach(async () => {
  await db.close();
});

it("gives, at any limit, the newest lines of the whole log across the stored lines, the expiries and the notes", async () => {
  const all = await loadTradeLog(db, { limit: 100 });
  const ids = all.entries.map((entry) => entry.id);
  expect(new Set(ids).size).toBe(12);
  expect(all.hasMore).toBe(false);

  for (const limit of [1, 5, 11, 12]) {
    const page = await loadTradeLog(db, { limit });
    expect(page.entries.map((entry) => entry.id)).toEqual(ids.slice(0, limit));
    expect(page.hasMore).toBe(limit < 12);
  }
});
