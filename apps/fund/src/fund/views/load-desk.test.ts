import { afterEach, beforeEach, expect, it } from "vitest";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { fills, orderNotes, orders } from "../fund-schema.ts";
import { addDays } from "../ledger/add-days.ts";
import { refreshMarketData } from "../market/refresh-market-data.ts";
import { fakeMarketProvider } from "../testing/fake-market-provider.ts";
import { readyFund } from "../testing/ready-fund.ts";
import { seed } from "../testing/seed.ts";
import { loadDesk, loadTodo } from "./load-desk.ts";
import { loadFundState } from "./load-fund-state.ts";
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

it("asks for a dividend from its pay date on, or from its ex-date while the source gives no pay date", async () => {
  const session = await seed.teamSession(db, "2026-06-01");
  for (const symbol of ["AAPL", "MSFT"]) {
    const order = await seed.order(db, {
      teamSessionId: session.id,
      symbol,
      side: "buy",
      quantity: 10,
      limitPrice: 100,
      placedFor: "2026-06-01",
      validUntil: "2026-06-01",
      status: "expired",
    });
    await db.insert(fills).values({
      orderId: order.id,
      symbol,
      side: "buy",
      quantity: 10,
      price: 100,
      fee: 1,
      filledOn: "2026-06-01",
    });
  }
  const provider = fakeMarketProvider({
    dividends: {
      AAPL: [{ exDate: "2026-06-10", amount: 0.25, payDate: "2026-06-30" }],
      MSFT: [{ exDate: "2026-06-10", amount: 0.5 }],
    },
  });
  await refreshMarketData(db, {
    now: new Date("2026-06-10T22:00:00Z"),
    provider,
    symbols: ["AAPL", "MSFT"],
  });

  const askedOn = async (today: string) => {
    const { dividends } = await loadTodo(db, loadFundState(db, { today }), {
      provider,
      now: new Date(`${today}T16:00:00Z`),
      today,
      reader: "investor",
    });
    return dividends.map(({ symbol }) => symbol);
  };
  expect(await askedOn("2026-06-29")).toEqual(["MSFT"]);
  expect(await askedOn("2026-06-30")).toEqual(["AAPL", "MSFT"]);
});
