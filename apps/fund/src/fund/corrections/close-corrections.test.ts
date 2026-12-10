import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { dailyBars, fills, tradeLogEntries } from "../fund-schema.ts";
import { readyFund } from "../testing/ready-fund.ts";
import { seed } from "../testing/seed.ts";
import { loadFundState } from "../views/load-fund-state.ts";
import { correctClose } from "./correct-close.ts";
import { deleteCloseCorrection } from "./delete-close-correction.ts";

const TODAY = "2026-06-03";
const TRADING_DAY = "2026-06-02";

let db: TestDb;

beforeEach(async () => {
  db = await createTestDb();
  await readyFund(db);
  const teamSession = await seed.teamSession(db, "2026-06-01");
  const order = await seed.order(db, {
    teamSessionId: teamSession.id,
    symbol: "AAPL",
    side: "buy",
    quantity: 10,
    limitPrice: 200,
    placedFor: "2026-06-01",
    validUntil: "2026-06-01",
    status: "filled",
  });
  await db.insert(fills).values({
    orderId: order.id,
    symbol: "AAPL",
    side: "buy",
    quantity: 10,
    price: 200,
    fee: 0,
    filledOn: "2026-06-01",
  });
  await seed.closes(db, "AAPL", [
    ["2026-06-01", 200],
    [TRADING_DAY, 210],
  ]);
});

afterEach(async () => {
  await db.close();
});

const holdingValue = async () => {
  const state = await loadFundState(db, { today: TODAY });
  const aapl = state.portfolio.positions.find(
    (position) => position.symbol === "AAPL",
  );
  return { nav: state.portfolio.nav, close: aapl?.price };
};

describe("the user's correction of a close", () => {
  it("values the holding at the corrected close, also after the cache is written again, and at the cached close once deleted", async () => {
    const before = await holdingValue();
    expect(before.close).toBe(210);

    await correctClose(db, {
      symbol: "AAPL",
      date: TRADING_DAY,
      close: 220,
      note: "The exchange's official close.",
    });
    const corrected = await holdingValue();
    expect(corrected.close).toBe(220);
    expect(corrected.nav).toBe(before.nav + 100);

    await db
      .update(dailyBars)
      .set({ close: 215 })
      .where(
        and(eq(dailyBars.symbol, "AAPL"), eq(dailyBars.date, TRADING_DAY)),
      );
    expect((await holdingValue()).close).toBe(220);

    const [line] = await db
      .select()
      .from(tradeLogEntries)
      .where(eq(tradeLogEntries.kind, "correction"));
    expect(line).toMatchObject({ symbol: "AAPL", date: TRADING_DAY });

    const state = await loadFundState(db, { today: TODAY });
    const id = state.bars.get("AAPL")?.at(-1)?.correction?.id;
    expect(id).toBeDefined();
    await deleteCloseCorrection(db, id ?? "");
    expect((await holdingValue()).close).toBe(215);
    expect(
      await db
        .select()
        .from(tradeLogEntries)
        .where(eq(tradeLogEntries.kind, "correction")),
    ).toEqual([]);
  });

  it("denies a stock the fund never held and a date with no stored close", async () => {
    await expect(
      correctClose(db, {
        symbol: "MSFT",
        date: TRADING_DAY,
        close: 400,
        note: "A guess.",
      }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      correctClose(db, {
        symbol: "AAPL",
        date: "2026-05-30",
        close: 200,
        note: "A Saturday.",
      }),
    ).rejects.toMatchObject({ status: 404 });
  });
});
