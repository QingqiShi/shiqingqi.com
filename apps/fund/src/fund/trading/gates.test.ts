import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { getStatus } from "../book/get-status.ts";
import { recordFill } from "../desk/record-fill.ts";
import { dailyBars, instruments } from "../fund-schema.ts";
import { closeTeamSession } from "../team-sessions/close-team-session.ts";
import { openTeamSession } from "../team-sessions/open-team-session.ts";
import { fakeMarketProvider } from "../testing/fake-market-provider.ts";
import {
  FIRST_DAY,
  FRIDAY_BEFORE,
  PM,
  readyFund,
  RISK,
  ROSTER,
} from "../testing/ready-fund.ts";
import { seed } from "../testing/seed.ts";
import { inNewYork, setNewYorkClock } from "../testing/set-new-york-clock.ts";
import { getTradeLog } from "./get-trade-log.ts";
import { placeOrder } from "./place-order.ts";

let db: TestDb;
let teamSessionId: string;

beforeEach(async () => {
  setNewYorkClock(FIRST_DAY);
  db = await createTestDb();
  await readyFund(db);
  teamSessionId = (
    await openTeamSession(db, {
      roster: ROSTER,
    })
  ).teamSession.id;
});

afterEach(async () => {
  vi.useRealTimers();
  await db.close();
});

const buyAapl = (quantity = 10) => ({
  pm: PM,
  teamSessionId,
  symbol: "AAPL",
  side: "buy" as const,
  quantity,
  limitPrice: 195,
  validUntil: "2026-06-03",
  unfilledPlan: "Look again on Thursday.",
  provider: fakeMarketProvider(),
});

const breachCodes = (codes: string[]) => ({
  status: 409,
  code: "order_check",
  details: {
    breaches: codes.map((code): unknown => expect.objectContaining({ code })),
  },
});

describe("placing an order", () => {
  it("opens a buy that passes the checks at once, with its trade log entry", async () => {
    await seed.investmentCase(db, "AAPL");
    await expect(
      placeOrder(db, { ...buyAapl(), pm: RISK }),
    ).rejects.toMatchObject({ status: 403, code: "wrong_role" });
    await expect(
      placeOrder(db, { ...buyAapl(), reason: "[made-up] It is cheap." }),
    ).rejects.toMatchObject({ status: 400, code: "reason_on_buy" });

    const order = await placeOrder(db, buyAapl());
    expect(order).toMatchObject({
      status: "open",
      placedFor: FIRST_DAY,
      signedBy: null,
    });
    const [entry] = await getTradeLog(db, { symbol: "AAPL" });
    expect(entry).toMatchObject({ kind: "buy", orderId: order.id });
    expect(entry.rationale).toContain("Look again on Thursday.");

    const status = await getStatus(db, { agent: PM });
    expect(status.orders).toEqual([
      expect.objectContaining({ id: order.id, status: "open" }),
    ]);

    const closed = await closeTeamSession(db, teamSessionId, { minutes: null });
    expect(closed.live.map((live) => live.id)).toEqual([order.id]);
  });

  it("denies a buy with no current case that says own, and a first buy with no bear case", async () => {
    await expect(placeOrder(db, buyAapl())).rejects.toMatchObject(
      breachCodes(["no_own_case"]),
    );
    await seed.investmentCase(db, "AAPL", { decision: "watch" });
    await expect(placeOrder(db, buyAapl())).rejects.toMatchObject(
      breachCodes(["no_own_case"]),
    );
    await seed.investmentCase(db, "AAPL", { bearAnswer: " " });
    await expect(placeOrder(db, buyAapl())).rejects.toMatchObject(
      breachCodes(["no_bear_case"]),
    );
  });

  it("denies an order that breaks a hard rule or a limit and names each breach", async () => {
    await seed.investmentCase(db, "AAPL");
    // The deposit that readyFund puts in is $25,000, so the purchase limit of 40% is $10,000.
    await expect(placeOrder(db, buyAapl(52))).rejects.toMatchObject(
      breachCodes(["above_purchase_limit"]),
    );
    await expect(placeOrder(db, buyAapl(200))).rejects.toMatchObject(
      breachCodes([
        "insufficient_cash",
        "above_purchase_limit",
        "above_main_risk_limit",
      ]),
    );
    await expect(
      placeOrder(db, { ...buyAapl(), side: "sell", quantity: 5 }),
    ).rejects.toMatchObject(breachCodes(["shares_not_sellable"]));
  });

  it("counts a holding whose current case no longer says own under the main risk of its last case to own", async () => {
    // MSFT: 60 held at the $200 close is $12,000. Another $3,900 of AAPL under the same main risk passes 60% of the $25,000 net value.
    await seed.closes(db, "MSFT", [[FRIDAY_BEFORE, 200]]);
    await seed.investmentCase(db, "MSFT");
    const msft = await seed.order(db, {
      teamSessionId,
      symbol: "MSFT",
      side: "buy",
      quantity: 60,
      limitPrice: 200,
      placedFor: FIRST_DAY,
      validUntil: FIRST_DAY,
    });
    await recordFill(db, {
      orderId: msft.id,
      quantity: 60,
      price: 200,
      fee: 1,
      filledOn: FIRST_DAY,
      now: inNewYork(FIRST_DAY),
    });
    await seed.investmentCase(db, "MSFT", { decision: "pass" });
    await seed.investmentCase(db, "AAPL");
    await expect(placeOrder(db, buyAapl(20))).rejects.toMatchObject(
      breachCodes(["above_main_risk_limit"]),
    );
  });

  it("denies a buy of a symbol that the market data source does not know, and stores nothing of a priced symbol when it denies the buy", async () => {
    await expect(
      placeOrder(db, { ...buyAapl(), symbol: "ZZZZ" }),
    ).rejects.toMatchObject({ status: 404, code: "unknown_symbol" });

    const provider = fakeMarketProvider({
      closes: { GLOBX: [["2026-05-29", 30]] },
    });
    await expect(
      placeOrder(db, {
        ...buyAapl(),
        symbol: "GLOBX",
        limitPrice: 30,
        provider,
      }),
    ).rejects.toMatchObject(breachCodes(["no_own_case"]));
    expect(
      await db
        .select({ symbol: instruments.symbol })
        .from(instruments)
        .where(eq(instruments.symbol, "GLOBX")),
    ).toEqual([]);
    expect(
      await db
        .select({ date: dailyBars.date })
        .from(dailyBars)
        .where(eq(dailyBars.symbol, "GLOBX")),
    ).toEqual([]);
  });

  it("reserves no cash for a proposal from before orders went straight to the trading desk", async () => {
    // The deposit is $25,000. The proposal would take all of it, but it can no longer open.
    await seed.order(db, {
      teamSessionId,
      symbol: "AAPL",
      side: "buy",
      quantity: 120,
      limitPrice: 200,
      placedFor: FIRST_DAY,
      validUntil: "2026-06-03",
      status: "proposed",
    });
    await seed.investmentCase(db, "AAPL");
    expect(await placeOrder(db, buyAapl())).toMatchObject({ status: "open" });
  });
});
