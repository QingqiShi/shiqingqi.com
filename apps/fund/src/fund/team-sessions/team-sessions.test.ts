import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { getStatus } from "../book/get-status.ts";
import { markCancelHandled } from "../desk/mark-cancel-handled.ts";
import { recordFill } from "../desk/record-fill.ts";
import {
  agents,
  cashEntries,
  tradeLogEntries,
  teamSessions,
  orders,
} from "../fund-schema.ts";
import { addToMessageLog } from "../message-log/add-to-message-log.ts";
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
import { placeOrder } from "../trading/place-order.ts";
import type { Order } from "../types.ts";
import { loadDesk } from "../views/load-desk.ts";
import { loadTeamSession } from "../views/load-team-session.ts";
import { closeTeamSession } from "./close-team-session.ts";
import { interruptTeamSession } from "./interrupt-team-session.ts";
import { latestStartFailure } from "./latest-start-failure.ts";
import { listTeamSessions } from "./list-team-sessions.ts";
import { openTeamSession } from "./open-team-session.ts";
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
  return openTeamSession(db, {
    roster: ROSTER,
  });
};

const desk = () => loadDesk(db, { provider: fakeMarketProvider() });

const stored = async (id: string) =>
  (await db.select().from(orders).where(eq(orders.id, id)))[0];

const teamSessionNow = async (id: string) =>
  (await db.select().from(teamSessions).where(eq(teamSessions.id, id)))[0];

const kindsOf = async (orderId: string) =>
  (
    await db
      .select({ kind: tradeLogEntries.kind })
      .from(tradeLogEntries)
      .where(eq(tradeLogEntries.orderId, orderId))
  )
    .map((row) => row.kind)
    .sort();

const proposal = (teamSessionId: string, patch: Partial<Order> = {}) =>
  seed.order(db, {
    teamSessionId,
    symbol: "AAPL",
    side: "buy",
    quantity: 1,
    limitPrice: 190,
    placedFor: FIRST_DAY,
    validUntil: "2026-06-05",
    status: "proposed",
    ...patch,
  });

const buyAapl = (teamSessionId: string) => ({
  pm: PM,
  teamSessionId,
  symbol: "AAPL",
  side: "buy" as const,
  quantity: 1,
  limitPrice: 190,
  validUntil: "2026-06-05",
  unfilledPlan: "Look again on Thursday.",
  provider: fakeMarketProvider(),
});

/** Places a buy of AAPL, after writing a case on AAPL that says own. */
const placeAapl = async (teamSessionId: string) => {
  await seed.investmentCase(db, "AAPL");
  return placeOrder(db, buyAapl(teamSessionId));
};

describe("openTeamSession", () => {
  it("dates each new session by the New York date of its start, any number on one date", async () => {
    const first = await start(FIRST_DAY);
    expect(first).toMatchObject({
      resumed: false,
      teamSession: { date: FIRST_DAY, key: FIRST_DAY },
    });
    await closeTeamSession(db, first.teamSession.id, {
      minutes: "Nothing yet.",
    });

    const second = await start(FIRST_DAY, { at: "10:30" });
    expect(second).toMatchObject({
      resumed: false,
      teamSession: { date: FIRST_DAY, key: `${FIRST_DAY}-2`, status: "open" },
    });
    expect(second.teamSession.id).not.toBe(first.teamSession.id);
    await closeTeamSession(db, second.teamSession.id, { minutes: null });

    const late = await start("2026-06-01", { at: "23:30" });
    expect(late.teamSession).toMatchObject({
      date: FIRST_DAY,
      key: `${FIRST_DAY}-3`,
    });
    await closeTeamSession(db, late.teamSession.id, { minutes: null });
    const next = await start("2026-06-02", { at: "00:30" });
    expect(next.teamSession).toMatchObject({
      date: "2026-06-02",
      key: "2026-06-02",
    });
    expect(
      (await listTeamSessions(db)).map((teamSession) => teamSession.key),
    ).toEqual([FIRST_DAY, `${FIRST_DAY}-2`, `${FIRST_DAY}-3`, "2026-06-02"]);
  });

  it("books no cash: a fund with no deposit starts with USD 0 and denies a buy for lack of cash", async () => {
    await db.delete(cashEntries);
    const { teamSession } = await start(FIRST_DAY);
    expect(await getStatus(db, { agent: PM })).toMatchObject({
      nav: 0,
      cash: 0,
    });
    const withCashBreach: unknown = expect.arrayContaining([
      expect.objectContaining({ code: "insufficient_cash" }),
    ]);
    await expect(placeAapl(teamSession.id)).rejects.toMatchObject({
      code: "order_check",
      details: { breaches: withCashBreach },
    });
  });

  it("resumes the latest session when it did not close, on any date, with its proposals still proposed", async () => {
    const { teamSession } = await start(FIRST_DAY);
    const proposed = await proposal(teamSession.id);
    await interruptTeamSession(db, teamSession.id, "Usage ran out.");
    expect((await teamSessionNow(teamSession.id)).status).toBe("interrupted");
    await expect(
      addToMessageLog(db, {
        teamSessionId: teamSession.id,
        agent: PM,
        kind: "private_message",
        toAgents: [RISK.id],
        body: "Hello.",
      }),
    ).rejects.toMatchObject({ code: "team_session_not_open" });

    const resumed = await start("2026-06-02");
    expect(resumed).toMatchObject({
      resumed: true,
      teamSession: { id: teamSession.id, date: FIRST_DAY, key: FIRST_DAY },
    });
    expect((await teamSessionNow(teamSession.id)).status).toBe("open");
    expect((await stored(proposed.id)).status).toBe("proposed");

    // A runner process that stopped without saying so leaves the session open.
    expect(await start("2026-06-02", { at: "09:00" })).toMatchObject({
      resumed: true,
      teamSession: { id: teamSession.id },
    });

    // The Desk takes the session resumed today as today's work.
    const placed = await placeAapl(teamSession.id);
    await closeTeamSession(db, teamSession.id, { minutes: null });
    const today = await desk();
    expect(today.latestTeamSession?.workedToday).toBe(true);
    expect(today.open.map((ticket) => ticket.id)).toEqual([placed.id]);
    expect(today.waiting.map((order) => order.id)).toEqual([proposed.id]);
  });

  it("lets a start of the scheduled job begin one session a day: a new one after an interrupted session, which ends as it stands, and none once a session began after its time", async () => {
    const jobStart = (on: string, at: string, dailyAt: string) => {
      setNewYorkClock(on, at);
      return openTeamSession(db, {
        roster: ROSTER,
        dailyStartAt: inNewYork(on, dailyAt),
      });
    };

    const first = await jobStart(FIRST_DAY, "07:30", "07:30");
    expect(first).toMatchObject({ resumed: false, endedInterrupted: null });
    if (!("teamSession" in first))
      throw new Error("The first start began no session.");
    const approved = await proposal(first.teamSession.id, {
      status: "open",
      signedBy: RISK.id,
      signoffVerdict: "approve",
    });
    await interruptTeamSession(
      db,
      first.teamSession.id,
      "The PM could not work.",
      {
        unsolved: [{ agentId: PM.id, reason: "unavailable" }],
      },
    );

    // The retry of the same day finds a session that began after its time.
    expect(await jobStart(FIRST_DAY, "09:00", "07:30")).toMatchObject({
      alreadyBegan: { key: FIRST_DAY },
    });
    expect((await teamSessionNow(first.teamSession.id)).status).toBe(
      "interrupted",
    );

    const next = await jobStart("2026-06-02", "07:30", "07:30");
    expect(next).toMatchObject({ resumed: false, endedInterrupted: FIRST_DAY });
    if (!("teamSession" in next))
      throw new Error("The next day began no session.");
    expect(next.teamSession.id).not.toBe(first.teamSession.id);
    expect((await teamSessionNow(first.teamSession.id)).status).toBe("closed");
    expect((await stored(approved.id)).status).toBe("open");
    const ended = await loadTeamSession(db, first.teamSession.id, {
      provider: fakeMarketProvider(),
    });
    expect(ended?.closing).toEqual({ kind: "couldNotWork" });
    expect(ended?.messageLog.at(-1)?.kind).toBe("closed");

    // A start by hand resumes an interrupted session, as it always did.
    await interruptTeamSession(db, next.teamSession.id, "Stopped.");
    expect(await start("2026-06-02", { at: "10:00" })).toMatchObject({
      resumed: true,
      teamSession: { id: next.teamSession.id },
    });
  });

  it("counts no trading day from before an order made on a day that is not a trading day, and reads an order past its last day as expired with nothing written", async () => {
    // A Saturday.
    const saturday = await start("2026-06-06");
    const live = (validUntil: string) =>
      seed.order(db, {
        teamSessionId: saturday.teamSession.id,
        symbol: "AAPL",
        side: "buy",
        quantity: 1,
        limitPrice: 190,
        placedFor: "2026-06-06",
        validUntil,
      });
    const intoTheWeek = await live("2026-06-10");
    const saturdayOnly = await live("2026-06-06");
    await closeTeamSession(db, saturday.teamSession.id, {
      minutes: "Two buys.",
    });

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
    await closeTeamSession(db, monday.teamSession.id, {
      minutes: "Nothing new.",
    });

    await start("2026-06-09");
    expect(await stored(intoTheWeek.id)).toMatchObject({ status: "open" });
    expect(await kindsOf(intoTheWeek.id)).toEqual([]);
  });

  it("keeps an order that the PM cancelled after it opened on the Desk in later sessions, until its last day has passed", async () => {
    const first = (await start(FIRST_DAY)).teamSession;
    const order = await placeAapl(first.id);
    await cancelOrder(db, {
      pm: PM,
      teamSessionId: first.id,
      orderId: order.id,
      reason: "The thesis changed.",
    });
    await closeTeamSession(db, first.id, { minutes: null });

    const second = (await start("2026-06-02")).teamSession;
    expect(second.id).not.toBe(first.id);
    expect((await desk()).cancelled.map((o) => o.id)).toEqual([order.id]);

    setNewYorkClock("2026-06-06");
    expect((await desk()).cancelled).toEqual([]);
  });

  it("takes a cancelled order off the Desk once the user says it is handled at the broker", async () => {
    const first = (await start(FIRST_DAY)).teamSession;
    const handled = await placeAapl(first.id);
    const left = await placeOrder(db, buyAapl(first.id));
    for (const order of [handled, left]) {
      await cancelOrder(db, {
        pm: PM,
        teamSessionId: first.id,
        orderId: order.id,
        reason: "The thesis changed.",
      });
    }

    await markCancelHandled(db, { orderId: handled.id });

    expect((await desk()).cancelled.map((o) => o.id)).toEqual([left.id]);
  });

  it("keeps a proposal from before orders went straight to the trading desk until the PM withdraws it or its last day passes, and never opens it", async () => {
    const first = (await start(FIRST_DAY)).teamSession;
    const kept = await proposal(first.id);
    const withdrawnLater = await proposal(first.id);
    const lapses = await proposal(first.id, { validUntil: FIRST_DAY });
    await closeTeamSession(db, first.id, { minutes: null });

    const second = (await start("2026-06-02")).teamSession;
    expect(
      (await getOrders(db, { status: ["expired"] })).map((o) => o.id),
    ).toEqual([lapses.id]);
    expect((await stored(lapses.id)).status).toBe("proposed");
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
    ).toEqual(expect.arrayContaining([kept.id, withdrawnLater.id]));

    expect(
      await cancelOrder(db, {
        pm: PM,
        teamSessionId: second.id,
        orderId: withdrawnLater.id,
        reason: "The idea is stale.",
      }),
    ).toMatchObject({ status: "withdrawn" });
    const closed = await closeTeamSession(db, second.id, { minutes: null });
    expect(closed.live).toEqual([]);
    expect((await stored(kept.id)).status).toBe("proposed");
  });

  it("takes every stored agent that the roster leaves out off the team, and keeps its name", async () => {
    await start(FIRST_DAY);
    setNewYorkClock("2026-06-02");
    const opened = await openTeamSession(db, { roster: [PM] });
    expect(opened.team.map((agent) => agent.id)).toEqual([PM.id]);
    const stored = await db
      .select({
        id: agents.id,
        name: agents.name,
        dismissedAt: agents.dismissedAt,
      })
      .from(agents);
    expect(
      stored
        .filter((agent) => agent.dismissedAt !== null)
        .map((agent) => agent.id)
        .toSorted(),
    ).toEqual(
      ROSTER.filter((agent) => agent.id !== PM.id)
        .map((agent) => agent.id)
        .toSorted(),
    );
    expect(stored.find((agent) => agent.id === RISK.id)?.name).toBe(RISK.name);
  });

  it("keeps a reminder due from its date until an agent cancels it", async () => {
    await start(FIRST_DAY);
    const reminder = await setReminder(db, {
      agent: TECH.id,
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

  it("shows a start that made no session until a session begins or is resumed after it", async () => {
    const first = await start(FIRST_DAY);
    await interruptTeamSession(db, first.teamSession.id, "Stopped.");
    await reportStartFailure(db, {
      reason: "The open was denied.",
      now: inNewYork("2026-06-02", "08:00"),
    });
    expect(await latestStartFailure(db)).toMatchObject({
      reason: "The open was denied.",
    });
    await start("2026-06-02", { at: "09:00" });
    expect(await latestStartFailure(db)).toBeNull();
  });
});

describe("closeTeamSession", () => {
  it("leaves the proposals from before orders went straight to the trading desk as they are: placing and cancelling took effect when made", async () => {
    const earlier = (await start(FIRST_DAY)).teamSession;
    const working = await seed.order(db, {
      teamSessionId: earlier.id,
      symbol: "AAPL",
      side: "buy",
      quantity: 2,
      limitPrice: 180,
      placedFor: FIRST_DAY,
      validUntil: "2026-06-05",
    });
    await closeTeamSession(db, earlier.id, { minutes: null });
    const { teamSession } = await start("2026-06-02");
    const approved = await placeAapl(teamSession.id);
    const withdrawnLater = await placeOrder(db, buyAapl(teamSession.id));
    const unsigned = await proposal(teamSession.id, {
      placedFor: "2026-06-02",
    });
    const cancel = (orderId: string, reason: string) =>
      cancelOrder(db, {
        pm: PM,
        teamSessionId: teamSession.id,
        orderId,
        reason,
      });
    await cancel(working.id, "The thesis changed.");
    await cancel(withdrawnLater.id, "The price ran away.");

    expect((await stored(approved.id)).status).toBe("open");
    for (const [id, reason] of [
      [working.id, "The thesis changed."],
      [withdrawnLater.id, "The price ran away."],
    ]) {
      expect(await stored(id)).toMatchObject({
        status: "cancelled",
        cancelInTeamSessionId: teamSession.id,
        cancelReason: reason,
      });
    }
    const kinds = async () =>
      (
        await db
          .select({ kind: tradeLogEntries.kind })
          .from(tradeLogEntries)
          .where(eq(tradeLogEntries.teamSessionId, teamSession.id))
      )
        .map((row) => row.kind)
        .sort();
    const decided = ["buy", "buy", "cancel_order", "cancel_order"];
    expect(await kinds()).toEqual(decided);

    const closed = await closeTeamSession(db, teamSession.id, {
      minutes: "One buy goes out.",
      usage: { tokens: 1 },
    });
    expect(closed.live.map((o) => o.id)).toEqual([approved.id]);
    expect(closed.waiting.map((o) => o.id)).toEqual([unsigned.id]);
    expect(closed.cancelled.map((o) => o.id).sort()).toEqual(
      [working.id, withdrawnLater.id].sort(),
    );
    expect((await stored(unsigned.id)).status).toBe("proposed");
    expect(await teamSessionNow(teamSession.id)).toMatchObject({
      status: "closed",
      minutes: "One buy goes out.",
    });
    expect(await kinds()).toEqual(decided);
    await expect(
      closeTeamSession(db, teamSession.id, { minutes: "Again." }),
    ).rejects.toMatchObject({ code: "team_session_not_open" });
  });
});
