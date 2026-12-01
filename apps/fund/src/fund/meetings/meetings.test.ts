import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { recordFill } from "../desk/record-fill.ts";
import {
  instruments,
  journalEntries,
  meetings,
  orders,
  universeUpdates,
} from "../fund-schema.ts";
import { BENCHMARK_SYMBOL, FX_SYMBOL } from "../guardrails.ts";
import { addToRecord } from "../record/add-to-record.ts";
import { setReminder } from "../reminders/set-reminder.ts";
import { fakeMarketProvider } from "../testing/fake-market-provider.ts";
import {
  FIRST_DAY,
  PM,
  readyFund,
  RISK,
  ROSTER,
  TECH,
} from "../testing/ready-fund.ts";
import { seed } from "../testing/seed.ts";
import { cancelOrder } from "../trading/cancel-order.ts";
import { proposeOrder } from "../trading/propose-order.ts";
import { signOff } from "../trading/sign-off.ts";
import type { Order } from "../types.ts";
import { closeMeeting } from "./close-meeting.ts";
import { interruptMeeting } from "./interrupt-meeting.ts";
import { openMeeting } from "./open-meeting.ts";

let db: TestDb;

beforeEach(async () => {
  db = await createTestDb();
  await readyFund(db);
});

afterEach(async () => {
  await db.close();
});

const open = (date: string) =>
  openMeeting(db, { date, roster: ROSTER, provider: fakeMarketProvider() });

const orderNow = async (id: string) =>
  (await db.select().from(orders).where(eq(orders.id, id)))[0];

const meetingNow = async (id: string) =>
  (await db.select().from(meetings).where(eq(meetings.id, id)))[0];

const proposal = (meetingId: string, patch: Partial<Order> = {}) =>
  seed.order(db, {
    meetingId,
    symbol: "AAPL",
    side: "buy",
    quantity: 1,
    limitPrice: 190,
    placedFor: FIRST_DAY,
    validUntil: "2026-06-05",
    status: "proposed",
    signedBy: null,
    signoffVerdict: null,
    ...patch,
  });

const buyAapl = (meetingId: string) => ({
  pm: PM,
  meetingId,
  symbol: "AAPL",
  side: "buy" as const,
  quantity: 1,
  limitPrice: 190,
  validUntil: "2026-06-05",
  unfilledPlan: "Look again on Thursday.",
  rationale: "A test buy.",
});

const approve = (meetingId: string, orderId: string) =>
  signOff(db, {
    risk: RISK,
    meetingId,
    orderId,
    verdict: "approve",
    note: "Within the policy.",
  });

describe("openMeeting", () => {
  it("books the deposit at the first meeting", async () => {
    const first = await open(FIRST_DAY);
    expect(first.deposit).toMatchObject({
      amountUsd: 25_000,
      gbpAmount: 20_000,
      gbpUsd: 1.25,
    });
    await closeMeeting(db, first.meeting.id, { minutes: "Nothing yet." });
    expect((await open("2026-06-02")).deposit).toBeNull();
    await expect(open(FIRST_DAY)).rejects.toMatchObject({
      code: "later_meeting_exists",
    });
  });

  it("refuses to open while the session before the meeting's date still runs", async () => {
    const tuesday = (now: string) =>
      openMeeting(db, {
        date: "2026-06-02",
        roster: ROSTER,
        provider: fakeMarketProvider(),
        now: new Date(now),
      });
    // 11:00 in New York on the Monday.
    await expect(tuesday("2026-06-01T15:00:00Z")).rejects.toMatchObject({
      code: "previous_session_not_over",
    });
    // 17:00 in New York on the Monday.
    expect((await tuesday("2026-06-01T21:00:00Z")).meeting.date).toBe(
      "2026-06-02",
    );
  });

  it("opens a day with no session, and counts no session from before an order made on it", async () => {
    // A Saturday.
    const saturday = await open("2026-06-06");
    const live = (validUntil: string) =>
      seed.order(db, {
        meetingId: saturday.meeting.id,
        symbol: "AAPL",
        side: "buy",
        quantity: 1,
        limitPrice: 190,
        placedFor: "2026-06-06",
        validUntil,
      });
    const intoTheWeek = await live("2026-06-10");
    const saturdayOnly = await live("2026-06-06");
    await closeMeeting(db, saturday.meeting.id, { minutes: "Two buys." });

    const monday = await open("2026-06-08");
    expect(monday.unrecordedOrders).toEqual([]);
    expect(monday.expiredOrders.map((o) => o.id)).toEqual([saturdayOnly.id]);
    expect((await orderNow(intoTheWeek.id)).checkedThrough).toBeNull();
    await closeMeeting(db, monday.meeting.id, { minutes: "Nothing new." });

    const tuesday = await open("2026-06-09");
    expect(tuesday.unrecordedOrders.map((o) => [o.id, o.through])).toEqual([
      [intoTheWeek.id, "2026-06-08"],
    ]);
  });

  it("opens with no answer for earlier sessions, counts them as not filled, and expires an order whose last day passed", async () => {
    const first = await open(FIRST_DAY);
    const live = (validUntil: string) =>
      seed.order(db, {
        meetingId: first.meeting.id,
        symbol: "AAPL",
        side: "buy",
        quantity: 1,
        limitPrice: 190,
        placedFor: FIRST_DAY,
        validUntil,
      });
    const stillValid = await live("2026-06-05");
    const lastDayPassed = await live(FIRST_DAY);
    await closeMeeting(db, first.meeting.id, { minutes: "Two buys." });

    const second = await open("2026-06-02");
    expect(second.unrecordedOrders.map((o) => [o.id, o.through])).toEqual(
      expect.arrayContaining([
        [stillValid.id, FIRST_DAY],
        [lastDayPassed.id, FIRST_DAY],
      ]),
    );
    expect(second.expiredOrders.map((o) => o.id)).toEqual([lastDayPassed.id]);
    expect(await orderNow(stillValid.id)).toMatchObject({
      status: "open",
      checkedThrough: FIRST_DAY,
    });
    expect((await orderNow(lastDayPassed.id)).status).toBe("expired");
    const kindsOf = async (orderId: string) =>
      (
        await db
          .select({ kind: journalEntries.kind })
          .from(journalEntries)
          .where(eq(journalEntries.orderId, orderId))
      )
        .map((row) => row.kind)
        .sort();
    expect(await kindsOf(stillValid.id)).toEqual(["not_filled"]);
    expect(await kindsOf(lastDayPassed.id)).toEqual(["expired", "not_filled"]);

    const fill = (filledOn: string) =>
      recordFill(db, {
        orderId: stillValid.id,
        quantity: 1,
        price: 189,
        fee: 1,
        filledOn,
      });
    await fill(FIRST_DAY);
    expect((await orderNow(stillValid.id)).status).toBe("filled");
    expect(await kindsOf(stillValid.id)).toEqual(["filled"]);
  });

  it("resumes an interrupted meeting on the same date with its proposals still proposed", async () => {
    const { meeting } = await open(FIRST_DAY);
    const proposed = await proposal(meeting.id);
    await interruptMeeting(db, meeting.id, "Usage ran out.");
    expect((await meetingNow(meeting.id)).status).toBe("interrupted");
    await expect(
      addToRecord(db, {
        meetingId: meeting.id,
        seat: PM,
        kind: "statement",
        body: "Hello.",
      }),
    ).rejects.toMatchObject({ code: "meeting_not_open" });
    expect((await orderNow(proposed.id)).status).toBe("proposed");

    const resumed = await open(FIRST_DAY);
    expect(resumed).toMatchObject({
      resumed: true,
      meeting: { id: meeting.id, status: "open" },
    });
    expect((await orderNow(proposed.id)).status).toBe("proposed");
  });

  it("abandons an older meeting that never closed, and keeps its approved orders live and its unsigned proposals waiting", async () => {
    const { meeting } = await open(FIRST_DAY);
    const approved = await proposeOrder(db, buyAapl(meeting.id));
    await approve(meeting.id, approved.id);
    const unsigned = await proposal(meeting.id);
    const next = await open("2026-06-02");
    expect(next.abandoned).toEqual([{ id: meeting.id, date: FIRST_DAY }]);
    expect((await meetingNow(meeting.id)).status).toBe("abandoned");
    expect((await orderNow(unsigned.id)).status).toBe("proposed");
    expect(next.waitingOrders.map((order) => order.id)).toEqual([unsigned.id]);
    expect((await orderNow(approved.id)).status).toBe("open");
    await expect(
      closeMeeting(db, meeting.id, { minutes: "Too late." }),
    ).rejects.toMatchObject({ code: "meeting_not_open" });
  });

  it("keeps an unsigned proposal waiting on a later day, where the risk officer signs it or the PM withdraws it, until its last day passes", async () => {
    const first = (await open(FIRST_DAY)).meeting;
    const signedLater = await proposal(first.id);
    const withdrawnLater = await proposal(first.id);
    const lapses = await proposal(first.id, { validUntil: FIRST_DAY });
    await closeMeeting(db, first.id, { minutes: null });

    const second = await open("2026-06-02");
    expect(second.expiredOrders.map((order) => order.id)).toEqual([lapses.id]);
    expect((await orderNow(lapses.id)).status).toBe("expired");
    await expect(
      recordFill(db, {
        orderId: lapses.id,
        quantity: 1,
        price: 189,
        fee: 1,
        filledOn: FIRST_DAY,
      }),
    ).rejects.toMatchObject({ status: 409 });
    expect(second.waitingOrders.map((order) => order.id)).toEqual([
      signedLater.id,
      withdrawnLater.id,
    ]);

    expect(await approve(second.meeting.id, signedLater.id)).toMatchObject({
      status: "open",
      placedFor: "2026-06-02",
    });
    expect(
      await cancelOrder(db, {
        pm: PM,
        meetingId: second.meeting.id,
        orderId: withdrawnLater.id,
        reason: "The idea is stale.",
      }),
    ).toMatchObject({ status: "withdrawn" });
    const closed = await closeMeeting(db, second.meeting.id, { minutes: null });
    expect(closed.live.map((order) => order.id)).toEqual([signedLater.id]);
  });

  it("names a live buy order of a stock that has left the universe", async () => {
    const first = await open(FIRST_DAY);
    const order = await proposeOrder(db, buyAapl(first.meeting.id));
    await approve(first.meeting.id, order.id);
    expect(first.buysOutsideUniverse).toEqual([]);
    await closeMeeting(db, first.meeting.id, { minutes: "Bought." });
    await db
      .insert(universeUpdates)
      .values({ attemptedAt: new Date(), outcome: "accepted" });
    await db
      .update(instruments)
      .set({ active: false })
      .where(eq(instruments.symbol, "AAPL"));

    expect((await open("2026-06-02")).buysOutsideUniverse).toEqual([
      {
        id: order.id,
        symbol: "AAPL",
        quantity: 1,
        limitPrice: 190,
        validUntil: "2026-06-05",
      },
    ]);
  });

  it("delivers each reminder once, again only when its own meeting resumes", async () => {
    await open(FIRST_DAY);
    await setReminder(db, {
      seat: TECH.id,
      dueOn: "2026-06-02",
      body: "Check the earnings date.",
      createdBy: PM.id,
    });
    const day2 = await open("2026-06-02");
    expect(Object.keys(day2.reminders)).toEqual([TECH.id]);
    await interruptMeeting(db, day2.meeting.id, "");
    expect((await open("2026-06-02")).reminders[TECH.id]).toHaveLength(1);
    expect((await open("2026-06-03")).reminders).toEqual({});
  });
});

describe("openMeeting and the market data", () => {
  it("opens when the source fails, and names each failure for the seats", async () => {
    const opened = await openMeeting(db, {
      date: FIRST_DAY,
      roster: ROSTER,
      provider: fakeMarketProvider({ failing: [BENCHMARK_SYMBOL, FX_SYMBOL] }),
    });
    expect(opened.meeting.status).toBe("open");
    expect(opened.deposit?.gbpUsd).toBe(1.25);
    expect(opened.fetchFailures.map((failure) => failure.symbol)).toEqual([
      BENCHMARK_SYMBOL,
      FX_SYMBOL,
    ]);
    expect(opened.fetchFailures[0]?.failed).toBe("prices");
    expect(opened.fetchFailures[0]?.note).toContain(BENCHMARK_SYMBOL);
  });
});

describe("closeMeeting", () => {
  it("leaves the unsigned proposals waiting: approvals, vetoes and every cancellation took effect when made", async () => {
    const earlier = (await open(FIRST_DAY)).meeting;
    const working = await seed.order(db, {
      meetingId: earlier.id,
      symbol: "AAPL",
      side: "buy",
      quantity: 2,
      limitPrice: 180,
      placedFor: FIRST_DAY,
      validUntil: "2026-06-05",
      checkedThrough: FIRST_DAY,
    });
    await closeMeeting(db, earlier.id, { minutes: null });
    const { meeting } = await open("2026-06-02");
    const approved = await proposeOrder(db, buyAapl(meeting.id));
    await approve(meeting.id, approved.id);
    const withdrawnLater = await proposeOrder(db, buyAapl(meeting.id));
    await approve(meeting.id, withdrawnLater.id);
    const vetoed = await proposeOrder(db, buyAapl(meeting.id));
    await signOff(db, {
      risk: RISK,
      meetingId: meeting.id,
      orderId: vetoed.id,
      verdict: "veto",
      note: "Too big.",
    });
    const unsigned = await proposal(meeting.id, { placedFor: "2026-06-02" });
    const cancel = (orderId: string, reason: string) =>
      cancelOrder(db, { pm: PM, meetingId: meeting.id, orderId, reason });
    await cancel(working.id, "The thesis changed.");
    await cancel(withdrawnLater.id, "The price ran away.");

    expect((await orderNow(approved.id)).status).toBe("open");
    expect((await orderNow(vetoed.id)).status).toBe("vetoed");
    for (const [id, reason] of [
      [working.id, "The thesis changed."],
      [withdrawnLater.id, "The price ran away."],
    ]) {
      expect(await orderNow(id)).toMatchObject({
        status: "cancelled",
        cancelInMeetingId: meeting.id,
        cancelReason: reason,
      });
    }
    const kinds = async () =>
      (
        await db
          .select({ kind: journalEntries.kind })
          .from(journalEntries)
          .where(eq(journalEntries.meetingId, meeting.id))
      )
        .map((row) => row.kind)
        .sort();
    const decided = ["buy", "buy", "cancel_order", "cancel_order", "vetoed"];
    expect(await kinds()).toEqual(decided);

    const closed = await closeMeeting(db, meeting.id, {
      minutes: "One buy goes out.",
      usage: { tokens: 1 },
    });
    expect(closed.live.map((o) => o.id)).toEqual([approved.id]);
    expect(closed.waiting.map((o) => o.id)).toEqual([unsigned.id]);
    expect(closed.cancelled.map((o) => o.id).sort()).toEqual(
      [working.id, withdrawnLater.id].sort(),
    );
    expect((await orderNow(unsigned.id)).status).toBe("proposed");
    expect(await meetingNow(meeting.id)).toMatchObject({
      status: "closed",
      minutes: "One buy goes out.",
    });
    expect(await kinds()).toEqual(decided);
    await expect(
      closeMeeting(db, meeting.id, { minutes: "Again." }),
    ).rejects.toMatchObject({ code: "meeting_not_open" });
  });
});
