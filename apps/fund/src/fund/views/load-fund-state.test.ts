import { afterEach, beforeEach, expect, it } from "vitest";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { getBook } from "../book/get-book.ts";
import { recordFill } from "../desk/record-fill.ts";
import {
  MADE_UP_DEPOSIT,
  putStartingDeposit,
} from "../testing/put-starting-deposit.ts";
import { seed } from "../testing/seed.ts";
import { BENCHMARK_SYMBOL } from "../trading-terms.ts";
import { loadFundState } from "./load-fund-state.ts";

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
