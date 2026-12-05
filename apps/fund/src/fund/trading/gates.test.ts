import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { getStatus } from "../book/get-status.ts";
import { recordFill } from "../desk/record-fill.ts";
import { dailyBars, instruments } from "../fund-schema.ts";
import { closeMeeting } from "../meetings/close-meeting.ts";
import { openMeeting } from "../meetings/open-meeting.ts";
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
import { setNewYorkClock } from "../testing/set-new-york-clock.ts";
import { cancelOrder } from "./cancel-order.ts";
import { getOrders } from "./get-orders.ts";
import { proposeOrder } from "./propose-order.ts";
import { signOff } from "./sign-off.ts";

let db: TestDb;
let meetingId: string;

beforeEach(async () => {
  setNewYorkClock(FIRST_DAY);
  db = await createTestDb();
  await readyFund(db);
  meetingId = (
    await openMeeting(db, {
      roster: ROSTER,
    })
  ).meeting.id;
});

afterEach(async () => {
  vi.useRealTimers();
  await db.close();
});

const buyAapl = (quantity = 10) => ({
  pm: PM,
  meetingId,
  symbol: "AAPL",
  side: "buy" as const,
  quantity,
  limitPrice: 195,
  validUntil: "2026-06-03",
  unfilledPlan: "Look again on Thursday.",
  rationale: "A test buy.",
  provider: fakeMarketProvider(),
});

describe("the risk gate", () => {
  it("accepts a buy with no recommendation, and makes it live at the risk officer's approval", async () => {
    await expect(
      proposeOrder(db, { ...buyAapl(), pm: TECH }),
    ).rejects.toMatchObject({ status: 403, code: "wrong_role" });

    const order = await proposeOrder(db, buyAapl());
    expect(order).toMatchObject({ status: "proposed", placedFor: FIRST_DAY });
    const unsigned = await proposeOrder(db, buyAapl(5));

    await expect(
      signOff(db, {
        risk: PM,
        meetingId,
        orderId: order.id,
        verdict: "approve",
        note: "",
      }),
    ).rejects.toMatchObject({ status: 403, code: "wrong_role" });
    const signed = await signOff(db, {
      risk: RISK,
      meetingId,
      orderId: order.id,
      verdict: "approve",
      note: "Within the policy.",
    });
    expect(signed).toMatchObject({
      status: "open",
      signedBy: "risk",
      signoffVerdict: "approve",
    });
    await expect(
      signOff(db, {
        risk: RISK,
        meetingId,
        orderId: order.id,
        verdict: "veto",
        note: "No.",
      }),
    ).rejects.toMatchObject({ code: "already_signed" });

    const status = await getStatus(db, { seat: RISK });
    expect(status.orders).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: order.id, riskOfficer: "approved" }),
        expect.objectContaining({ id: unsigned.id, riskOfficer: "none" }),
      ]),
    );
    expect(status.orders[0]).not.toHaveProperty("rationale");

    // A day on which the portfolio manager wrote no minutes closes all the same.
    const closed = await closeMeeting(db, meetingId, { minutes: null });
    expect(closed.live.map((live) => live.id)).toEqual([order.id]);
    expect(closed.waiting.map((waiting) => waiting.id)).toEqual([unsigned.id]);
  });

  it("cancels an order proposed today at once, and refuses to cancel it again", async () => {
    const order = await proposeOrder(db, buyAapl());
    const cancel = () =>
      cancelOrder(db, {
        pm: PM,
        meetingId,
        orderId: order.id,
        reason: "The price ran away.",
      });
    expect(await cancel()).toMatchObject({
      status: "withdrawn",
      statusNote: "The price ran away.",
    });
    await expect(cancel()).rejects.toMatchObject({
      status: 409,
      code: "not_cancellable",
    });
  });

  it("refuses an order that breaks a hard rule and names the breach", async () => {
    // The deposit that readyFund puts in is $25,000.
    await expect(proposeOrder(db, buyAapl(200))).rejects.toMatchObject({
      status: 409,
      code: "hard_rule",
      details: {
        breaches: [expect.objectContaining({ code: "insufficient_cash" })],
      },
    });
    await expect(
      proposeOrder(db, { ...buyAapl(), side: "sell", quantity: 5 }),
    ).rejects.toMatchObject({
      code: "hard_rule",
      details: {
        breaches: [expect.objectContaining({ code: "shares_not_sellable" })],
      },
    });
  });

  it("takes a buy of any symbol that the market data source prices, and refuses one it does not know", async () => {
    const order = await proposeOrder(db, {
      ...buyAapl(),
      symbol: "PLTR",
      limitPrice: 30,
      provider: fakeMarketProvider({ closes: { PLTR: [["2026-05-29", 30]] } }),
    });
    expect(order).toMatchObject({ status: "proposed", symbol: "PLTR" });
    await expect(
      proposeOrder(db, { ...buyAapl(), symbol: "ZZZZ" }),
    ).rejects.toMatchObject({ status: 404, code: "unknown_symbol" });
  });

  it("stores with a buy the stock and none of its prices, and nothing when the buy is refused", async () => {
    const provider = fakeMarketProvider({
      closes: {
        PLTR: [
          ["2026-05-01", 28],
          ["2026-05-22", 29],
          ["2026-05-29", 30],
        ],
      },
    });
    const pltr = { ...buyAapl(), symbol: "PLTR", limitPrice: 30, provider };
    await expect(
      proposeOrder(db, { ...pltr, quantity: 10_000 }),
    ).rejects.toMatchObject({ code: "hard_rule" });
    const storedOfPltr = async () => ({
      instrument: await db
        .select({ symbol: instruments.symbol })
        .from(instruments)
        .where(eq(instruments.symbol, "PLTR")),
      bars: (
        await db
          .select({ date: dailyBars.date })
          .from(dailyBars)
          .where(eq(dailyBars.symbol, "PLTR"))
          .orderBy(dailyBars.date)
      ).map((row) => row.date),
    });
    expect(await storedOfPltr()).toEqual({ instrument: [], bars: [] });

    await proposeOrder(db, pltr);
    expect(await storedOfPltr()).toEqual({
      instrument: [{ symbol: "PLTR" }],
      bars: [],
    });
  });

  it("checks the rules again at the approval: a late fill of a cancelled order can leave too little cash, and the refused order keeps waiting", async () => {
    // The deposit is $25,000; each buy is 100 AAPL at $195.
    const cancelled = await seed.order(db, {
      meetingId,
      symbol: "AAPL",
      side: "buy",
      quantity: 100,
      limitPrice: 195,
      placedFor: FIRST_DAY,
      validUntil: FIRST_DAY,
      status: "cancelled",
      cancelInMeetingId: meetingId,
    });
    const waiting = await proposeOrder(db, buyAapl(100));
    await recordFill(db, {
      orderId: cancelled.id,
      quantity: 100,
      price: 195,
      fee: 1,
      filledOn: FIRST_DAY,
    });
    await expect(
      signOff(db, {
        risk: RISK,
        meetingId,
        orderId: waiting.id,
        verdict: "approve",
        note: "Within the policy.",
      }),
    ).rejects.toMatchObject({
      status: 409,
      code: "hard_rule",
      details: {
        breaches: [expect.objectContaining({ code: "insufficient_cash" })],
      },
    });
    const [stillWaiting] = await getOrders(db, { status: ["proposed"] });
    expect(stillWaiting).toMatchObject({
      id: waiting.id,
      status: "proposed",
      signedBy: null,
      signoffVerdict: null,
    });
  });
});
