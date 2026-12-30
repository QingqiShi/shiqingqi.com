import { afterEach, beforeEach, expect, it } from "vitest";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { getBook } from "../book/get-book.ts";
import { recordFill } from "../desk/record-fill.ts";
import { loadOrderBook } from "../orders/load-order-book.ts";
import { recordTeamExpenses } from "../team-expenses/record-team-expenses.ts";
import {
  MADE_UP_DEPOSIT,
  putStartingDeposit,
} from "../testing/put-starting-deposit.ts";
import { seed } from "../testing/seed.ts";
import { BENCHMARK_SYMBOL } from "../trading-terms.ts";
import { loadFundNow, loadFundState } from "./load-fund-state.ts";

let db: TestDb;

beforeEach(async () => {
  db = await createTestDb();
  await seed.instruments(db);
});

afterEach(async () => {
  await db.close();
});

it("values a position bought on the fund's first day, before that day has a close", async () => {
  const start = "2026-11-24";
  await seed.closes(db, BENCHMARK_SYMBOL, [["2026-11-23", 6000]]);
  await seed.closes(db, "AAPL", [["2026-11-23", 200]]);
  await putStartingDeposit(db, {
    date: start,
    ...MADE_UP_DEPOSIT,
    benchmark: { price: 6000, pricedAt: new Date(`${start}T12:00:00Z`) },
  });
  const teamSession = await seed.teamSession(db, start);
  const order = await seed.order(db, {
    teamSessionId: teamSession.id,
    symbol: "AAPL",
    side: "buy",
    quantity: 10,
    limitPrice: 199,
    placedFor: start,
    validUntil: start,
  });
  await recordFill(db, {
    orderId: order.id,
    quantity: 10,
    price: 198,
    fee: 1,
    filledOn: start,
  });

  const state = await loadFundState(db, { today: start });
  expect(state.portfolio.cash).toBe(25_000 - 1981);
  expect(state.portfolio.nav).toBe(25_000 - 1981 + 2000);

  const book = await getBook(db, { date: "2026-11-25", history: true });
  expect(book.nav).toBe(25_019);
  expect(book.fees).toBe(1);
});

it("charges a tenth of the team's list-price expenses to the net value and its return, not to the book or the benchmark", async () => {
  const start = "2026-11-23";
  const today = "2026-11-25";
  await seed.closes(db, BENCHMARK_SYMBOL, [
    ["2026-11-23", 6000],
    ["2026-11-24", 6060],
    ["2026-11-25", 6120],
  ]);
  await putStartingDeposit(db, {
    date: start,
    ...MADE_UP_DEPOSIT,
    benchmark: { price: 6000, pricedAt: new Date(`${start}T12:00:00Z`) },
  });
  await seed.teamSession(db, "2026-11-24");
  const before = await loadFundState(db, { today });

  await recordTeamExpenses(db, [
    { teamSession: "2026-11-24", process: 0, agent: "pm", usd: 301.234 },
    { teamSession: "2026-11-24", process: 0, agent: "risk", usd: 198.766 },
  ]);
  const after = await loadFundState(db, { today });

  expect(after.portfolio.cash).toBe(before.portfolio.cash);
  expect(after.portfolio.nav).toBe(25_000);
  expect(after.teamExpenses).toBe(50);
  expect(after.returnPct).toBeCloseTo(-0.2);
  expect(after.benchmarkReturnPct).toBe(before.benchmarkReturnPct);
  expect(after.benchmarkComparable).toBe(true);
  expect(after.history.map(({ date, returnPct }) => [date, returnPct])).toEqual(
    [
      ["2026-11-23", 0],
      ["2026-11-24", expect.closeTo(-0.2)],
      ["2026-11-25", expect.closeTo(-0.2)],
    ],
  );
  const buyingPower = await loadOrderBook(db, {
    asOf: today,
    side: "buy",
    symbol: "AAPL",
  });
  expect(buyingPower.cash).toBe(25_000);

  // The prices that a device keeps are for one stamp of the book, on whatever page.
  expect(after).toMatchObject(await loadFundNow(db, { today }));

  const book = await getBook(db, { date: "2026-11-26", asOf: today });
  expect(book.cash).toBe(25_000);
  expect(book.netValue).toBe(24_950);
  expect(book.returnPct).toBeCloseTo(after.returnPct ?? Number.NaN);
  expect(book.benchmarkReturnPct).toBeCloseTo(2);
});
