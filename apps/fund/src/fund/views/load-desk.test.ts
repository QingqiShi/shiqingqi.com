import { afterEach, beforeEach, expect, it } from "vitest";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { orderNotes, orders } from "../fund-schema.ts";
import { addDays } from "../ledger/add-days.ts";
import { fakeMarketProvider } from "../testing/fake-market-provider.ts";
import { readyFund } from "../testing/ready-fund.ts";
import { seed } from "../testing/seed.ts";
import { loadDesk } from "./load-desk.ts";
import { marketToday } from "./market-today.ts";

let db: TestDb;

beforeEach(async () => {
  db = await createTestDb();
  await readyFund(db);
});

afterEach(() => db.close());

it("gives the runner the former team's orders without their texts, and the investor all of them", async () => {
  const today = marketToday(new Date());
  const session = await seed.teamSession(db, today);
  const order = {
    teamSessionId: session.id,
    symbol: "AAPL",
    side: "buy" as const,
    quantity: 1,
    limitPrice: 190,
    placedFor: today,
    unfilledPlan: "FORMER plan",
    rationale: "FORMER reason",
    signoffVerdict: "approve" as const,
    signoffNote: "FORMER sign-off",
  };
  const open = await seed.order(db, {
    ...order,
    status: "open",
    validUntil: addDays(today, 5),
  });
  await seed.order(db, {
    ...order,
    status: "expired",
    validUntil: addDays(today, -5),
  });
  await seed.order(db, {
    ...order,
    status: "cancelled",
    validUntil: addDays(today, 5),
    cancelInTeamSessionId: session.id,
    cancelReason: "FORMER cancel",
  });
  await db
    .insert(orderNotes)
    .values({ orderId: open.id, body: "FORMER note", archived: true });
  await db.update(orders).set({ archived: true });

  const read = async (reader: "investor" | "runner") => {
    const { open, pastLastDay, cancelled } = await loadDesk(db, {
      provider: fakeMarketProvider(),
      reader,
    });
    const shown = { open, pastLastDay, cancelled };
    expect(Object.values(shown).map((list) => list.length)).toEqual([1, 1, 1]);
    return new Set(JSON.stringify(shown).match(/FORMER [a-z-]+/g) ?? []);
  };
  expect(await read("runner")).toEqual(new Set());
  expect(await read("investor")).toEqual(
    new Set([
      "FORMER plan",
      "FORMER reason",
      "FORMER sign-off",
      "FORMER cancel",
      "FORMER note",
    ]),
  );
});
