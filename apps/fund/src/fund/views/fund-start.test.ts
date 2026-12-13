import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, it } from "vitest";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { getStatus } from "../book/get-status.ts";
import { recordFill } from "../desk/record-fill.ts";
import { teamSessions } from "../fund-schema.ts";
import { loadScoreboard } from "../scoreboard/load-scoreboard.ts";
import { recordTeamExpenses } from "../team-expenses/record-team-expenses.ts";
import { fakeMarketProvider } from "../testing/fake-market-provider.ts";
import { putStartingDeposit } from "../testing/put-starting-deposit.ts";
import { seed } from "../testing/seed.ts";
import { inNewYork } from "../testing/set-new-york-clock.ts";
import { BENCHMARK_SYMBOL } from "../trading-terms.ts";
import { loadFundState } from "./load-fund-state.ts";

const DEPOSIT_DAY = "2026-11-04";
const BASE = "2026-11-06";
const START = "2026-11-09";

let db: TestDb;

beforeEach(async () => {
  db = await createTestDb();
  await seed.instruments(db);
});

afterEach(async () => {
  await db.close();
});

/** A fund that the former team ran: a deposit, a buy and an expense, all marked as the former team's. */
async function formerTeamFund() {
  await seed.closes(db, BENCHMARK_SYMBOL, [
    [DEPOSIT_DAY, 5000],
    ["2026-11-05", 5050],
    [BASE, 5100],
    [START, 5202],
  ]);
  await seed.closes(db, "AAPL", [
    [DEPOSIT_DAY, 100],
    ["2026-11-05", 110],
    [BASE, 120],
    [START, 132],
  ]);
  await putStartingDeposit(db, {
    date: DEPOSIT_DAY,
    amountUsd: 10_000,
    benchmark: { price: 5000, pricedAt: inNewYork(DEPOSIT_DAY, "09:00") },
  });
  const former = await seed.teamSession(db, DEPOSIT_DAY);
  const order = await seed.order(db, {
    teamSessionId: former.id,
    symbol: "AAPL",
    side: "buy",
    quantity: 10,
    limitPrice: 100,
    placedFor: DEPOSIT_DAY,
    validUntil: DEPOSIT_DAY,
  });
  await recordFill(db, {
    orderId: order.id,
    quantity: 10,
    price: 100,
    fee: 0,
    filledOn: DEPOSIT_DAY,
    now: inNewYork(DEPOSIT_DAY, "17:00"),
  });
  await recordTeamExpenses(db, [
    { teamSession: DEPOSIT_DAY, process: 0, agent: "pm", usd: 40 },
  ]);
  await db
    .update(teamSessions)
    .set({ archived: true })
    .where(eq(teamSessions.id, former.id));
}

const scoreboardOn = (today: string) =>
  loadScoreboard(db, {
    provider: fakeMarketProvider(),
    now: inNewYork(today),
    today,
  });

it("has not started while only the former team's sessions exist", async () => {
  await formerTeamFund();

  const state = await loadFundState(db, { today: START });
  expect(state.start).toBeNull();
  expect(state.portfolio.nav).toBe(9000 + 1320);
  expect(state.returnPct).toBeNull();
  expect(state.history).toEqual([]);
  expect(state.teamExpenses).toBe(0);
  expect((await scoreboardOn(START)).fund).toBeNull();
});

it("measures the fund from the close before the current team's first session, with what the book held then", async () => {
  await formerTeamFund();
  await seed.teamSession(db, START);
  await recordTeamExpenses(db, [
    { teamSession: START, process: 0, agent: "pm", usd: 2.5 },
  ]);

  const state = await loadFundState(db, { today: START });
  // Cash 9,000 and 10 shares at 120: the rise from 100 to 120 before the base does not count.
  expect(state.start).toEqual({ date: START, baseDate: BASE, value: 10_200 });
  expect(state.teamExpenses).toBe(2.5);
  expect(state.returnPct).toBeCloseTo(((10_320 - 2.5) / 10_200 - 1) * 100);
  expect(state.benchmarkReturnPct).toBeCloseTo(2);
  expect(state.history[0]).toMatchObject({
    date: BASE,
    returnPct: 0,
    benchmarkPct: 0,
  });

  const [position] = state.portfolio.positions;
  expect(position.cost).toBe(1200);
  expect(position.unrealisedPnl).toBe(120);
  expect(position.lots[0]).toMatchObject({
    openedOn: DEPOSIT_DAY,
    sellableOn: "2026-12-04",
  });

  const { fund, spending } = await scoreboardOn(START);
  expect(fund).toMatchObject({
    startedOn: START,
    sinceStart: { from: START, fundPct: 1.2, sp500Pct: 2 },
    last30Days: null,
  });
  expect(spending).toMatchObject({ thisMonthUsd: 2.5, last30DaysUsd: 2.5 });

  const status = await getStatus(db, {
    agent: { id: "pm" },
    now: inNewYork(START, "17:00"),
  });
  expect(status).toMatchObject({
    startedOn: START,
    teamExpenses: { total: 2.5 },
    netValue: 10_317.5,
    returnSinceStartPct: 1.15,
    sp500ReturnSinceStartPct: 2,
  });
  expect(status.positions[0].lots).toEqual([
    { shares: 10, cost: 1200, marketValue: 1320, sellableOn: "2026-12-04" },
  ]);
});
