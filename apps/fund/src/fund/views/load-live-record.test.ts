import { afterEach, beforeEach, expect, it } from "vitest";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { openMeeting } from "../meetings/open-meeting.ts";
import { addToRecord } from "../record/add-to-record.ts";
import { dismissAnalyst } from "../seats/hire-analyst.ts";
import { fakeMarketProvider } from "../testing/fake-market-provider.ts";
import { PM, readyFund, RISK, ROSTER, TECH } from "../testing/ready-fund.ts";
import { proposeOrder } from "../trading/propose-order.ts";
import { signOff } from "../trading/sign-off.ts";
import { loadLiveRecord, loadOrdersStamp } from "./load-live-record.ts";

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
  const { meeting } = await openMeeting(db, { roster: ROSTER, now: NOW });
  const first = await loadLiveRecord(db, meeting.id, 0);
  expect(first?.status).toBe("open");
  expect(first?.record.map((line) => line.kind)).toEqual(["opened"]);
  expect(first?.seats?.map((seat) => seat.id).toSorted()).toEqual(
    ROSTER.map((seat) => seat.id).toSorted(),
  );
  expect(first?.orders).toBe(await loadOrdersStamp(db, meeting.id));
  expect(first?.activity).toBeNull();
  if (first == null) return;

  const quiet = await loadLiveRecord(db, meeting.id, 1, first.seatsStamp);
  expect(quiet).toMatchObject({
    record: [],
    seats: null,
    seatsStamp: first.seatsStamp,
    orders: first.orders,
  });

  await addToRecord(db, {
    meetingId: meeting.id,
    seat: PM,
    kind: "said",
    toEveryone: true,
    body: "Let us begin.",
  });
  await dismissAnalyst(db, {
    pm: PM,
    meetingId: meeting.id,
    analyst: TECH.id,
    reason: "Done.",
    now: NOW,
  });
  const changed = await loadLiveRecord(db, meeting.id, 1, first.seatsStamp);
  expect(changed?.record.map((line) => line.body)).toEqual([
    "Let us begin.",
    "Done.",
  ]);
  expect(changed?.seats?.find((seat) => seat.id === TECH.id)?.dismissed).toBe(
    true,
  );
  expect(changed?.seatsStamp).not.toBe(first.seatsStamp);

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
  const proposed = await loadOrdersStamp(db, meeting.id);
  expect(proposed).not.toBe(first.orders);
  await signOff(db, {
    risk: RISK,
    meetingId: meeting.id,
    orderId: order.id,
    verdict: "approve",
    note: "Fine.",
    now: NOW,
  });
  const signed = await loadLiveRecord(db, meeting.id, 3, changed?.seatsStamp);
  expect(signed?.orders).not.toBe(proposed);
  expect(signed?.seats).toBeNull();
});
