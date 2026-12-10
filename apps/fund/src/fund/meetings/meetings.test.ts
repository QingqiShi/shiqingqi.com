import { readFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { getStatus } from "../book/get-status.ts";
import { editFill } from "../desk/edit-fill.ts";
import { recordFill } from "../desk/record-fill.ts";
import { removeFill } from "../desk/remove-fill.ts";
import {
  cashEntries,
  instruments,
  tradeLogEntries,
  meetings,
  orders,
} from "../fund-schema.ts";
import { addToRecord } from "../record/add-to-record.ts";
import { cancelReminder } from "../reminders/cancel-reminder.ts";
import { setReminder } from "../reminders/set-reminder.ts";
import { teamReminders } from "../reminders/team-reminders.ts";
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
import { inNewYork, setNewYorkClock } from "../testing/set-new-york-clock.ts";
import { cancelOrder } from "../trading/cancel-order.ts";
import { getOrders } from "../trading/get-orders.ts";
import { getTradeLog } from "../trading/get-trade-log.ts";
import { proposeOrder } from "../trading/propose-order.ts";
import { signOff } from "../trading/sign-off.ts";
import { BENCHMARK_SYMBOL } from "../trading-terms.ts";
import type { Order } from "../types.ts";
import { loadDesk } from "../views/load-desk.ts";
import { loadMeeting } from "../views/load-meeting.ts";
import { closeMeeting } from "./close-meeting.ts";
import { interruptMeeting } from "./interrupt-meeting.ts";
import { latestStartFailure } from "./latest-start-failure.ts";
import { listMeetings } from "./list-meetings.ts";
import { openMeeting } from "./open-meeting.ts";
import { reportStartFailure } from "./report-start-failure.ts";

let db: TestDb;

beforeEach(async () => {
  db = await createTestDb();
  await readyFund(db);
});

afterEach(async () => {
  vi.useRealTimers();
  await db.close();
});

/** Starts work at `at` on `on` in New York. */
const start = (on: string, { at = "08:00" }: { at?: string } = {}) => {
  setNewYorkClock(on, at);
  return openMeeting(db, {
    roster: ROSTER,
  });
};

const desk = () => loadDesk(db, { provider: fakeMarketProvider() });

const stored = async (id: string) =>
  (await db.select().from(orders).where(eq(orders.id, id)))[0];

const meetingNow = async (id: string) =>
  (await db.select().from(meetings).where(eq(meetings.id, id)))[0];

const kindsOf = async (orderId: string) =>
  (
    await db
      .select({ kind: tradeLogEntries.kind })
      .from(tradeLogEntries)
      .where(eq(tradeLogEntries.orderId, orderId))
  )
    .map((row) => row.kind)
    .sort();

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
  provider: fakeMarketProvider(),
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
  it("dates each new session by the New York date of its start, any number on one date", async () => {
    const first = await start(FIRST_DAY);
    expect(first).toMatchObject({
      resumed: false,
      meeting: { date: FIRST_DAY, key: FIRST_DAY },
    });
    await closeMeeting(db, first.meeting.id, { minutes: "Nothing yet." });

    const second = await start(FIRST_DAY, { at: "10:30" });
    expect(second).toMatchObject({
      resumed: false,
      meeting: { date: FIRST_DAY, key: `${FIRST_DAY}-2`, status: "open" },
    });
    expect(second.meeting.id).not.toBe(first.meeting.id);
    await closeMeeting(db, second.meeting.id, { minutes: null });

    const late = await start("2026-06-01", { at: "23:30" });
    expect(late.meeting).toMatchObject({
      date: FIRST_DAY,
      key: `${FIRST_DAY}-3`,
    });
    await closeMeeting(db, late.meeting.id, { minutes: null });
    const next = await start("2026-06-02", { at: "00:30" });
    expect(next.meeting).toMatchObject({
      date: "2026-06-02",
      key: "2026-06-02",
    });
    expect((await listMeetings(db)).map((meeting) => meeting.key)).toEqual([
      FIRST_DAY,
      `${FIRST_DAY}-2`,
      `${FIRST_DAY}-3`,
      "2026-06-02",
    ]);
  });

  it("books no cash: a fund with no deposit starts with USD 0 and refuses a buy for lack of cash", async () => {
    await db.delete(cashEntries);
    const { meeting } = await start(FIRST_DAY);
    expect(await getStatus(db, { seat: PM })).toMatchObject({
      nav: 0,
      cash: 0,
    });
    await expect(proposeOrder(db, buyAapl(meeting.id))).rejects.toMatchObject({
      code: "hard_rule",
      details: {
        breaches: [expect.objectContaining({ code: "insufficient_cash" })],
      },
    });
  });

  it("carries on the latest session when it did not close, on any date, with its proposals still proposed", async () => {
    const { meeting } = await start(FIRST_DAY);
    const proposed = await proposal(meeting.id);
    await interruptMeeting(db, meeting.id, "Usage ran out.");
    expect((await meetingNow(meeting.id)).status).toBe("interrupted");
    await expect(
      addToRecord(db, {
        meetingId: meeting.id,
        seat: PM,
        kind: "message",
        toSeats: [RISK.id],
        body: "Hello.",
      }),
    ).rejects.toMatchObject({ code: "meeting_not_open" });

    const resumed = await start("2026-06-02");
    expect(resumed).toMatchObject({
      resumed: true,
      meeting: { id: meeting.id, date: FIRST_DAY, key: FIRST_DAY },
    });
    expect((await meetingNow(meeting.id)).status).toBe("open");
    expect((await stored(proposed.id)).status).toBe("proposed");

    // A run that stopped without saying so leaves the session open.
    expect(await start("2026-06-02", { at: "09:00" })).toMatchObject({
      resumed: true,
      meeting: { id: meeting.id },
    });

    // The Desk takes the session carried on today as today's work.
    await approve(meeting.id, proposed.id);
    await closeMeeting(db, meeting.id, { minutes: null });
    const today = await desk();
    expect(today.latestMeeting?.workedToday).toBe(true);
    expect(today.open.map((ticket) => ticket.id)).toEqual([proposed.id]);
  });

  it("lets a start of the daily job begin one session a day: a new one after a cut-off session, which ends as it stands, and none once a session began after its time", async () => {
    const jobStart = (on: string, at: string, dailyAt: string) => {
      setNewYorkClock(on, at);
      return openMeeting(db, {
        roster: ROSTER,
        dailyStartAt: inNewYork(on, dailyAt),
      });
    };

    const first = await jobStart(FIRST_DAY, "07:30", "07:30");
    expect(first).toMatchObject({ resumed: false, endedCutOff: null });
    if (!("meeting" in first))
      throw new Error("The first start began no session.");
    const approved = await proposal(first.meeting.id, {
      status: "open",
      signedBy: RISK.id,
      signoffVerdict: "approve",
    });
    await interruptMeeting(db, first.meeting.id, "The PM could not work.", {
      unsolved: [{ seatId: PM.id, reason: "down" }],
    });

    // The retry of the same day finds a session that began after its time.
    expect(await jobStart(FIRST_DAY, "09:00", "07:30")).toMatchObject({
      alreadyBegan: { key: FIRST_DAY },
    });
    expect((await meetingNow(first.meeting.id)).status).toBe("interrupted");

    const next = await jobStart("2026-06-02", "07:30", "07:30");
    expect(next).toMatchObject({ resumed: false, endedCutOff: FIRST_DAY });
    if (!("meeting" in next)) throw new Error("The next day began no session.");
    expect(next.meeting.id).not.toBe(first.meeting.id);
    expect((await meetingNow(first.meeting.id)).status).toBe("closed");
    expect((await stored(approved.id)).status).toBe("open");
    const ended = await loadMeeting(db, first.meeting.id, {
      provider: fakeMarketProvider(),
    });
    expect(ended?.pmCouldNotWork).toBe(true);
    expect(ended?.record.at(-1)?.kind).toBe("closed");

    // A start by hand carries a cut-off session on, as it always did.
    await interruptMeeting(db, next.meeting.id, "Stopped.");
    expect(await start("2026-06-02", { at: "10:00" })).toMatchObject({
      resumed: true,
      meeting: { id: next.meeting.id },
    });
  });

  it("counts no trading day from before an order made on a day that is not a trading day, and reads an order past its last day as expired with nothing written", async () => {
    // A Saturday.
    const saturday = await start("2026-06-06");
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

    setNewYorkClock("2026-06-08");
    expect(
      (await getOrders(db, { status: ["expired"] })).map((o) => o.id),
    ).toEqual([saturdayOnly.id]);
    expect((await stored(saturdayOnly.id)).status).toBe("open");
    expect(await kindsOf(saturdayOnly.id)).toEqual([]);
    expect(
      (await getTradeLog(db)).filter((line) => line.kind === "expired"),
    ).toMatchObject([{ orderId: saturdayOnly.id, date: "2026-06-06" }]);
    expect((await desk()).open.map((ticket) => ticket.id)).toEqual([
      intoTheWeek.id,
    ]);

    const monday = await start("2026-06-08");
    await closeMeeting(db, monday.meeting.id, { minutes: "Nothing new." });

    await start("2026-06-09");
    expect(await stored(intoTheWeek.id)).toMatchObject({ status: "open" });
    expect(await kindsOf(intoTheWeek.id)).toEqual([]);
  });

  it("keeps an order the PM cancelled after it went live on the Desk in later sessions, until its last day has passed", async () => {
    const first = (await start(FIRST_DAY)).meeting;
    const order = await proposeOrder(db, buyAapl(first.id));
    await approve(first.id, order.id);
    await cancelOrder(db, {
      pm: PM,
      meetingId: first.id,
      orderId: order.id,
      reason: "The thesis changed.",
    });
    await closeMeeting(db, first.id, { minutes: null });

    const second = (await start("2026-06-02")).meeting;
    expect(second.id).not.toBe(first.id);
    expect((await desk()).cancelled.map((o) => o.id)).toEqual([order.id]);

    setNewYorkClock("2026-06-06");
    expect((await desk()).cancelled).toEqual([]);
  });

  it("keeps an unsigned proposal waiting in later sessions, where the risk officer signs it or the PM withdraws it, until its last day passes", async () => {
    const first = (await start(FIRST_DAY)).meeting;
    const signedLater = await proposal(first.id);
    const withdrawnLater = await proposal(first.id);
    const lapses = await proposal(first.id, { validUntil: FIRST_DAY });
    await closeMeeting(db, first.id, { minutes: null });

    const second = (await start("2026-06-02")).meeting;
    expect(
      (await getOrders(db, { status: ["expired"] })).map((o) => o.id),
    ).toEqual([lapses.id]);
    expect((await stored(lapses.id)).status).toBe("proposed");
    await expect(approve(second.id, lapses.id)).rejects.toMatchObject({
      code: "not_waiting",
    });
    await expect(
      recordFill(db, {
        orderId: lapses.id,
        quantity: 1,
        price: 189,
        fee: 1,
        filledOn: FIRST_DAY,
      }),
    ).rejects.toMatchObject({ status: 409 });
    expect(
      (await getOrders(db, { status: ["proposed"] })).map((o) => o.id),
    ).toEqual(expect.arrayContaining([signedLater.id, withdrawnLater.id]));

    expect(await approve(second.id, signedLater.id)).toMatchObject({
      status: "open",
      placedFor: "2026-06-02",
    });
    expect(
      await cancelOrder(db, {
        pm: PM,
        meetingId: second.id,
        orderId: withdrawnLater.id,
        reason: "The idea is stale.",
      }),
    ).toMatchObject({ status: "withdrawn" });
    const closed = await closeMeeting(db, second.id, { minutes: null });
    expect(closed.live.map((order) => order.id)).toEqual([signedLater.id]);
  });

  it("keeps a reminder due from its date until a seat cancels it", async () => {
    await start(FIRST_DAY);
    const reminder = await setReminder(db, {
      seat: TECH.id,
      dueOn: "2026-06-02",
      body: "Check the earnings date.",
      createdBy: PM.id,
    });
    const due = (today: string) =>
      teamReminders(db, { today, due: true }).then((list) =>
        list.map((item) => item.id),
      );
    expect(await due(FIRST_DAY)).toEqual([]);
    expect(await due("2026-06-02")).toEqual([reminder.id]);
    expect(await due("2026-06-03")).toEqual([reminder.id]);
    await cancelReminder(db, { id: reminder.id, note: "Done." });
    expect(await due("2026-06-03")).toEqual([]);
  });

  it("shows a start that made no session until a session begins or carries on after it", async () => {
    const first = await start(FIRST_DAY);
    await interruptMeeting(db, first.meeting.id, "Stopped.");
    await reportStartFailure(db, {
      reason: "The open was refused.",
      now: inNewYork("2026-06-02", "08:00"),
    });
    expect(await latestStartFailure(db)).toMatchObject({
      reason: "The open was refused.",
    });
    await start("2026-06-02", { at: "09:00" });
    expect(await latestStartFailure(db)).toBeNull();
  });
});

describe("a fund that worked under the rule of one meeting a day", () => {
  // The rows that the program of that rule wrote over three days, run on
  // its own code: a deposit, a buy that expired and its "not filled" lines,
  // proposals it dropped, a day it abandoned, a delivered reminder and a
  // fill. `nav` is its book's NAV on the fourth day. Shaped by hand on what
  // that program wrote, and counted in `nav`: the two `universe_updates`
  // rows, the inactive stock, and a buy of which 1 of 2 shares filled, which
  // that program stored as filled with the rest ended.
  const fixture = z
    .object({
      nav: z.number(),
      rows: z.record(z.string(), z.array(z.unknown())),
    })
    .parse(
      JSON.parse(
        readFileSync(
          new URL("testing/one-meeting-a-day.json", import.meta.url),
          "utf8",
        ),
      ),
    );
  const ids = (rows: readonly { id: string }[]) => rows.map((row) => row.id);

  it("reads the same after the migrations, keeps no not-filled line, shows no order twice as expired, and starts a session on the next day", async () => {
    const old = await createTestDb({
      before: {
        through: "0000_initial",
        seed: async (client) => {
          for (const [table, rows] of Object.entries(fixture.rows)) {
            await client.query(
              `insert into ${table} select * from json_populate_recordset(null::${table}, $1::json)`,
              [JSON.stringify(rows)],
            );
          }
        },
      },
    });
    const kept = db;
    db = old;
    try {
      expect(
        (await listMeetings(db)).map((meeting) => [
          meeting.key,
          meeting.status,
        ]),
      ).toEqual([
        ["2026-06-01", "closed"],
        ["2026-06-02", "closed"],
        ["2026-06-03", "closed"],
      ]);

      const now = inNewYork("2026-06-04");
      const status = await getStatus(db, { seat: PM, now });
      expect(status.nav).toBe(fixture.nav);
      expect(status.cash).toBe(25_000 - (2 * 198 + 1) - (199 + 1));
      expect(
        status.positions.map((position) => [position.symbol, position.shares]),
      ).toEqual([["AAPL", 3]]);
      expect(status.orders).toEqual([]);

      const storedStatus = new Map(
        z
          .array(z.object({ id: z.string(), status: z.string() }))
          .parse(fixture.rows.orders)
          .map((order) => [order.id, order.status]),
      );
      const all = await getOrders(db, {}, { now });
      expect(new Map(all.map((order) => [order.id, order.status]))).toEqual(
        storedStatus,
      );
      const expired = await getOrders(db, { status: ["expired"] }, { now });
      expect(ids(expired)).toEqual(
        ids(all.filter((order) => order.status === "expired")),
      );
      const log = await getTradeLog(db, {}, { now, language: "en" });
      expect(
        log
          .filter((entry) => entry.orderId === expired[0]?.id)
          .map((entry) => entry.kind)
          .toSorted(),
      ).toEqual(["buy", "expired"]);
      expect(log.map((entry) => entry.kind).toSorted()).toEqual([
        "buy",
        "buy",
        "expired",
        "filled",
        "filled",
      ]);
      expect(
        (await db.select().from(instruments)).map((row) => row.symbol).sort(),
      ).toEqual(["AAPL", BENCHMARK_SYMBOL].sort());

      expect(
        (await teamReminders(db, { today: "2026-06-04", due: true })).map(
          (reminder) => reminder.body,
        ),
      ).toEqual(["Check the earnings date."]);

      // The order that program ended after a part fill stays ended when
      // the user edits or takes out that fill.
      const ended = "7e2c4f1a-5d3b-4c8e-9a61-2b7d0c9e4f10";
      const endedFill = "7e2c4f1a-5d3b-4c8e-9a61-2b7d0c9e4f11";
      await editFill(db, {
        fillId: endedFill,
        quantity: 1,
        price: 198.5,
        fee: 1,
        filledOn: "2026-06-03",
        now,
      });
      expect((await stored(ended)).status).toBe("filled");
      await removeFill(db, { fillId: endedFill, now });
      expect((await stored(ended)).status).toBe("filled");

      const opened = await start("2026-06-04");
      expect(opened).toMatchObject({
        resumed: false,
        meeting: { date: "2026-06-04", key: "2026-06-04" },
      });
      expect((await desk()).latestMeeting?.id).toBe(opened.meeting.id);
    } finally {
      db = kept;
      await old.close();
    }
  });
});

describe("closeMeeting", () => {
  it("leaves the unsigned proposals waiting: approvals, vetoes and every cancellation took effect when made", async () => {
    const earlier = (await start(FIRST_DAY)).meeting;
    const working = await seed.order(db, {
      meetingId: earlier.id,
      symbol: "AAPL",
      side: "buy",
      quantity: 2,
      limitPrice: 180,
      placedFor: FIRST_DAY,
      validUntil: "2026-06-05",
    });
    await closeMeeting(db, earlier.id, { minutes: null });
    const { meeting } = await start("2026-06-02");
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

    expect((await stored(approved.id)).status).toBe("open");
    expect((await stored(vetoed.id)).status).toBe("vetoed");
    for (const [id, reason] of [
      [working.id, "The thesis changed."],
      [withdrawnLater.id, "The price ran away."],
    ]) {
      expect(await stored(id)).toMatchObject({
        status: "cancelled",
        cancelInMeetingId: meeting.id,
        cancelReason: reason,
      });
    }
    const kinds = async () =>
      (
        await db
          .select({ kind: tradeLogEntries.kind })
          .from(tradeLogEntries)
          .where(eq(tradeLogEntries.meetingId, meeting.id))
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
    expect((await stored(unsigned.id)).status).toBe("proposed");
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
