import { afterEach, beforeEach, expect, it } from "vitest";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { upsertRoster } from "../agents/upsert-roster.ts";
import { addToMessageLog } from "../message-log/add-to-message-log.ts";
import { openTeamSession } from "../team-sessions/open-team-session.ts";
import { fakeMarketProvider } from "../testing/fake-market-provider.ts";
import { PM, readyFund, ROSTER, TECH } from "../testing/ready-fund.ts";
import { seed } from "../testing/seed.ts";
import { cancelOrder } from "../trading/cancel-order.ts";
import { placeOrder } from "../trading/place-order.ts";
import {
  loadLiveMessageLog,
  loadOrdersStamp,
} from "./load-live-message-log.ts";

let db: TestDb;
const NOW = new Date("2026-06-01T12:00:00Z");

beforeEach(async () => {
  db = await createTestDb();
  await readyFund(db);
});

afterEach(async () => {
  await db.close();
});

it("gives a poll the new entries, the team only when it changed since the poll's stamp, and an orders stamp that moves with each order action", async () => {
  const { teamSession } = await openTeamSession(db, {
    roster: ROSTER,
    now: NOW,
  });
  const first = await loadLiveMessageLog(db, teamSession.id, 0);
  expect(first?.status).toBe("open");
  expect(first?.messageLog.map((line) => line.kind)).toEqual(["opened"]);
  expect(first?.agents?.map((agent) => agent.id).toSorted()).toEqual(
    ROSTER.map((agent) => agent.id).toSorted(),
  );
  expect(first?.orders).toBe(await loadOrdersStamp(db, teamSession.id));
  if (first == null) return;

  const quiet = await loadLiveMessageLog(
    db,
    teamSession.id,
    1,
    first.agentsStamp,
  );
  expect(quiet).toMatchObject({
    messageLog: [],
    agents: null,
    agentsStamp: first.agentsStamp,
    orders: first.orders,
  });

  await addToMessageLog(db, {
    teamSessionId: teamSession.id,
    agent: PM,
    kind: "said",
    toEveryone: true,
    body: "Let us begin.",
  });
  // The next start sends a roster without the analysts.
  await upsertRoster(db, [PM], NOW);
  const changed = await loadLiveMessageLog(
    db,
    teamSession.id,
    1,
    first.agentsStamp,
  );
  expect(changed?.messageLog.map((line) => line.body)).toEqual([
    "Let us begin.",
  ]);
  expect(
    changed?.agents?.find((agent) => agent.id === TECH.id)?.dismissed,
  ).toBe(true);
  expect(changed?.agentsStamp).not.toBe(first.agentsStamp);

  await seed.investmentCase(db, "AAPL");
  const order = await placeOrder(db, {
    pm: PM,
    teamSessionId: teamSession.id,
    symbol: "AAPL",
    side: "buy",
    quantity: 1,
    limitPrice: 200,
    validUntil: "2026-06-05",
    unfilledPlan: "Look again.",
    rationale: "A start.",
    provider: fakeMarketProvider(),
    now: NOW,
  });
  const placed = await loadOrdersStamp(db, teamSession.id);
  expect(placed).not.toBe(first.orders);
  await cancelOrder(db, {
    pm: PM,
    teamSessionId: teamSession.id,
    orderId: order.id,
    reason: "Changed view.",
    now: NOW,
  });
  const cancelled = await loadLiveMessageLog(
    db,
    teamSession.id,
    3,
    changed?.agentsStamp,
  );
  expect(cancelled?.orders).not.toBe(placed);
  expect(cancelled?.agents).toBeNull();
});
