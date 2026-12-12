import { afterEach, beforeEach, expect, it } from "vitest";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { cancelReminder } from "../reminders/cancel-reminder.ts";
import { setReminder } from "../reminders/set-reminder.ts";
import { openTeamSession } from "../team-sessions/open-team-session.ts";
import { fakeMarketProvider } from "../testing/fake-market-provider.ts";
import { PM, readyFund, RISK, ROSTER } from "../testing/ready-fund.ts";
import { seed } from "../testing/seed.ts";
import { cancelOrder } from "../trading/cancel-order.ts";
import { placeOrder } from "../trading/place-order.ts";
import { sessionWork } from "./session-work.ts";

let db: TestDb;
const NOW = new Date("2026-06-01T12:00:00Z");

beforeEach(async () => {
  db = await createTestDb();
  await readyFund(db);
});

afterEach(async () => {
  await db.close();
});

it("gives each agent what the book shows it did in the session, including a reminder it cancelled and the earlier orders that the PM cancelled or withdrew", async () => {
  const { teamSession } = await openTeamSession(db, {
    roster: ROSTER,
    now: NOW,
  });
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
  const earlierTeamSessionId = (await seed.teamSession(db, "2026-05-29")).id;
  const unsigned = await seed.order(db, {
    teamSessionId: earlierTeamSessionId,
    symbol: "MSFT",
    side: "buy",
    quantity: 1,
    limitPrice: 390,
    placedFor: "2026-05-29",
    validUntil: "2026-06-05",
    status: "proposed",
  });
  const earlier = await seed.order(db, {
    teamSessionId: earlierTeamSessionId,
    symbol: "MSFT",
    side: "buy",
    quantity: 2,
    limitPrice: 400,
    placedFor: "2026-05-29",
    validUntil: "2026-06-05",
  });
  const reminder = await setReminder(db, {
    agent: PM.id,
    dueOn: "2026-06-03",
    body: "Check the fill.",
    createdBy: RISK.id,
    teamSessionId: teamSession.id,
  });
  await cancelReminder(db, {
    id: reminder.id,
    note: "No longer needed.",
    by: { agentId: PM.id, teamSessionId: teamSession.id, language: "en" },
  });

  for (const orderId of [earlier.id, unsigned.id]) {
    await cancelOrder(db, {
      pm: PM,
      teamSessionId: teamSession.id,
      orderId,
      reason: "Changed view.",
      now: NOW,
    });
  }

  const of = (agentId: string) =>
    sessionWork(db, { teamSessionId: teamSession.id, agentId, now: NOW });
  const pm = await of(PM.id);
  expect(pm).toMatchObject({
    placed: [{ id: order.id, status: "open" }],
    remindersSet: [],
  });
  expect(pm.cancelled.map((order) => order.id).toSorted()).toEqual(
    [earlier.id, unsigned.id].toSorted(),
  );
  expect(pm.remindersCancelled).toHaveLength(1);
  expect(pm.remindersCancelled[0]).toContain("Check the fill.");
  expect(pm.remindersCancelled[0]).toContain("No longer needed.");
  expect(await of(RISK.id)).toMatchObject({
    placed: [],
    cancelled: [],
    remindersSet: [{ id: reminder.id, status: "cancelled" }],
    remindersCancelled: [],
  });
});
