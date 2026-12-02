import { afterEach, beforeEach, expect, it } from "vitest";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { openMeeting } from "../meetings/open-meeting.ts";
import { cancelReminder } from "../reminders/cancel-reminder.ts";
import { setReminder } from "../reminders/set-reminder.ts";
import { fakeMarketProvider } from "../testing/fake-market-provider.ts";
import { PM, readyFund, RISK, ROSTER } from "../testing/ready-fund.ts";
import { seed } from "../testing/seed.ts";
import { cancelOrder } from "../trading/cancel-order.ts";
import { proposeOrder } from "../trading/propose-order.ts";
import { signOff } from "../trading/sign-off.ts";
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

it("gives each seat what the book shows it did in the session, also a reminder it cancelled and the earlier orders the PM cancelled or withdrew", async () => {
  const { meeting } = await openMeeting(db, {
    roster: ROSTER,
    provider: fakeMarketProvider(),
    now: NOW,
  });
  const order = await proposeOrder(db, {
    pm: PM,
    meetingId: meeting.id,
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
  await signOff(db, {
    risk: RISK,
    meetingId: meeting.id,
    orderId: order.id,
    verdict: "approve",
    note: "Fine.",
    now: NOW,
  });
  const earlierMeetingId = (await seed.meeting(db, "2026-05-29")).id;
  const unsigned = await seed.order(db, {
    meetingId: earlierMeetingId,
    symbol: "MSFT",
    side: "buy",
    quantity: 1,
    limitPrice: 390,
    placedFor: "2026-05-29",
    validUntil: "2026-06-05",
    status: "proposed",
    signedBy: null,
    signoffVerdict: null,
  });
  const earlier = await seed.order(db, {
    meetingId: earlierMeetingId,
    symbol: "MSFT",
    side: "buy",
    quantity: 2,
    limitPrice: 400,
    placedFor: "2026-05-29",
    validUntil: "2026-06-05",
  });
  const reminder = await setReminder(db, {
    seat: PM.id,
    dueOn: "2026-06-03",
    body: "Check the fill.",
    createdBy: RISK.id,
    meetingId: meeting.id,
  });
  await cancelReminder(db, {
    id: reminder.id,
    note: "No longer needed.",
    by: { seatId: PM.id, meetingId: meeting.id, language: "en" },
  });

  for (const orderId of [earlier.id, unsigned.id]) {
    await cancelOrder(db, {
      pm: PM,
      meetingId: meeting.id,
      orderId,
      reason: "Changed view.",
      now: NOW,
    });
  }

  const of = (seatId: string) =>
    sessionWork(db, { meetingId: meeting.id, seatId, now: NOW });
  const pm = await of(PM.id);
  expect(pm).toMatchObject({
    proposed: [{ id: order.id, status: "open" }],
    signedOff: [],
    remindersSet: [],
  });
  expect(pm.cancelled.map((order) => order.id).toSorted()).toEqual(
    [earlier.id, unsigned.id].toSorted(),
  );
  expect(pm.remindersCancelled).toHaveLength(1);
  expect(pm.remindersCancelled[0]).toContain("Check the fill.");
  expect(pm.remindersCancelled[0]).toContain("No longer needed.");
  expect(await of(RISK.id)).toMatchObject({
    proposed: [],
    cancelled: [],
    signedOff: [{ id: order.id, verdict: "approve" }],
    remindersSet: [{ id: reminder.id, status: "cancelled" }],
    remindersCancelled: [],
  });
});
