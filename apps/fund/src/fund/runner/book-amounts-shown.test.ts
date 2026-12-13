import { afterEach, beforeEach, expect, it } from "vitest";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { upsertRoster } from "../agents/upsert-roster.ts";
import { recordFill } from "../desk/record-fill.ts";
import { instruments } from "../fund-schema.ts";
import { fakeMarketProvider } from "../testing/fake-market-provider.ts";
import { ROSTER, readyFund } from "../testing/ready-fund.ts";
import { seed } from "../testing/seed.ts";
import { BENCHMARK_SYMBOL } from "../trading-terms.ts";
import type { TeamSession } from "../types.ts";
import { handleRunnerRequest } from "./handle-runner-request.ts";
import { RUNNER_HEADERS } from "./runner-headers.ts";

const SECRET = "test-runner-secret";
/** Wednesday 10 June 2026, after the close in New York. */
const WEDNESDAY = new Date("2026-06-10T22:00:00Z");
/** The fund holds 137 ACME, bought at $41.30 for $5,658.10, worth $6,850 at the close of $50. */
const SHARES = 137;

let db: TestDb;
let session: TeamSession;
let openOrderId: string;
const provider = fakeMarketProvider({
  closes: { ACME: [["2026-06-10", 50]] },
});

async function call(tool: string, input: unknown = {}) {
  const response = await handleRunnerRequest(
    new Request(`http://localhost/api/runner/${tool}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${SECRET}`,
        "Content-Type": "application/json",
        [RUNNER_HEADERS.agent]: "pm",
        [RUNNER_HEADERS.teamSession]: session.id,
        [RUNNER_HEADERS.request]: crypto.randomUUID(),
      },
      body: JSON.stringify(input),
    }),
    tool,
    {
      secret: SECRET,
      db: () => db,
      provider: () => provider,
      language: "en",
      now: () => WEDNESDAY,
    },
  );
  return JSON.stringify(await response.json());
}

/** True when `text` gives the fund's shares, cost or value in ACME. */
function showsHolding(text: string): boolean {
  return /\b137\b|5,?658\.1|6,?850\b/.test(text);
}

beforeEach(async () => {
  db = await createTestDb();
  await readyFund(db);
  await upsertRoster(db, ROSTER, WEDNESDAY);
  const earlier = await seed.teamSession(db, "2026-06-02", "closed");
  session = await seed.teamSession(db, "2026-06-10", "open");
  await db
    .insert(instruments)
    .values({ symbol: "ACME", kind: "stock", name: "Acme" })
    .onConflictDoNothing();
  await seed.closes(db, "ACME", [["2026-06-10", 50]]);
  await seed.closes(db, BENCHMARK_SYMBOL, [["2026-06-10", 5100]]);
  const bought = await seed.order(db, {
    teamSessionId: earlier.id,
    symbol: "ACME",
    side: "buy",
    quantity: SHARES,
    limitPrice: 42,
    placedFor: "2026-06-02",
    validUntil: "2026-06-02",
  });
  await recordFill(db, {
    orderId: bought.id,
    quantity: SHARES,
    price: 41.3,
    fee: 0,
    filledOn: "2026-06-02",
    language: "en",
    now: WEDNESDAY,
  });
  openOrderId = (
    await seed.order(db, {
      teamSessionId: earlier.id,
      symbol: "ACME",
      side: "sell",
      quantity: SHARES,
      limitPrice: 70,
      placedFor: "2026-06-02",
      validUntil: "2026-07-31",
    })
  ).id;
});

afterEach(async () => {
  await db.close();
});

it("shows no tool answer the fund's shares, cost or value in a stock until the ideal portfolio is written, and every one after it", async () => {
  const reads = async () => [
    await call("get_status"),
    await call("get_orders"),
    await call("get_trade_log"),
    await call("session_work", { teamSessionId: session.id }),
  ];
  const before = [
    ...(await reads()),
    await call("get_scoreboard"),
    await call("get_cases"),
    await call("session_opening"),
    await call("place_order", {
      symbol: "ACME",
      side: "sell",
      quantity: 500,
      limitPrice: 60,
      validUntil: "2026-06-12",
      unfilledPlan: "Let it lapse.",
      rationale: "The case is broken.",
    }),
  ];
  expect(before.filter(showsHolding)).toEqual([]);
  expect(before[0]).toContain("ACME");

  await call("write_case", {
    symbol: "ACME",
    decision: "own",
    marketBelieves: "The market believes Acme's orders peaked this year.",
    whyWrong: "Signed contracts already cover next year's output.",
    edgeKind: "fact",
    proof: "The third-quarter report shows the backlog.",
    proofBy: "2026-11-15",
    wrongIf: [{ condition: "Backlog falls below 2 billion", checkBy: null }],
    scenarios: {
      downside: { price: 40, by: "2027-06-10" },
      base: { price: 60, by: "2027-06-10" },
      upside: { price: 75, by: "2027-06-10" },
    },
    confidence: 0.6,
    mainRisk: "orders",
  });
  // NAV is about $26,200, so 100 more ACME at $60 takes the stock past the purchase limit of 40%.
  const refusedBuy = await call("place_order", {
    symbol: "ACME",
    side: "buy",
    quantity: 100,
    limitPrice: 60,
    validUntil: "2026-06-12",
    unfilledPlan: "Let it lapse.",
    rationale: "Add to the case.",
  });
  expect(refusedBuy).toContain("above_purchase_limit");
  expect(showsHolding(refusedBuy)).toBe(false);
  expect(refusedBuy).not.toMatch(/8,?220/);
  const written = await call("write_ideal_portfolio", {
    items: [{ symbol: "ACME", weight: 0.3 }],
    rationale: "The stock rests on the case for its orders.",
  });
  expect(written).toContain('"weightsWithheldUntilWritten":true');
  const [status, orders, tradeLog] = await reads();
  expect([status, orders, tradeLog].every(showsHolding)).toBe(true);
});

it("withholds the shares of an order that the portfolio manager cancels before the ideal portfolio", async () => {
  const cancelled = await call("cancel_order", {
    orderId: openOrderId,
    reason: "The case changed.",
  });
  expect(cancelled).toContain("cancelled");
  expect(showsHolding(cancelled)).toBe(false);
});
