import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { fills, instruments, spinOffs } from "../fund-schema.ts";
import { BENCHMARK_SYMBOL, FX_SYMBOL } from "../guardrails.ts";
import { bookStartingDeposit } from "../ledger/book-starting-deposit.ts";
import { FRIDAY_BEFORE, readyFund } from "../testing/ready-fund.ts";
import { seed } from "../testing/seed.ts";
import { bookSymbols } from "./book-symbols.ts";

const THURSDAY = new Date("2026-06-04T16:00:00Z");

let db: TestDb;

beforeEach(async () => {
  db = await createTestDb();
  await readyFund(db);
});

afterEach(async () => {
  await db.close();
});

describe("bookSymbols", () => {
  it("has the benchmark and GBPUSD from the first meeting of an empty fund", async () => {
    expect(
      await bookSymbols(db, { firstMeeting: "2026-06-01", now: THURSDAY }),
    ).toEqual([
      { symbol: BENCHMARK_SYMBOL, since: "2026-06-01" },
      { symbol: FX_SYMBOL, since: "2026-06-01" },
    ]);
  });

  it("has every stock held or sold out, both sides of a spin-off and the stocks of proposed and open orders, but no GBPUSD once the deposit is booked", async () => {
    await bookStartingDeposit(db, "2026-06-01");
    const meeting = await seed.meeting(db, "2026-06-01");
    const order = (symbol: string, status: "open" | "proposed" | "expired") =>
      seed.order(db, {
        meetingId: meeting.id,
        symbol,
        side: "buy",
        quantity: 1,
        limitPrice: 100,
        placedFor: "2026-06-03",
        validUntil: "2026-06-05",
        status,
      });
    const fill = async (
      symbol: string,
      side: "buy" | "sell",
      filledOn: string,
    ) => {
      const { id } = await order(symbol, "expired");
      await db.insert(fills).values({
        orderId: id,
        symbol,
        side,
        quantity: 1,
        price: 100,
        fee: 1,
        filledOn,
      });
    };
    await fill("AAPL", "buy", "2026-06-02");
    await fill("MSFT", "buy", "2026-06-04");
    await fill("MSFT", "sell", "2026-07-10");
    await fill("HON", "buy", "2026-06-05");
    await db.insert(instruments).values({
      symbol: "SOLS",
      kind: "stock",
      name: "Solstice Advanced Materials",
    });
    await db.insert(spinOffs).values({
      parentSymbol: "HON",
      date: "2026-06-22",
      newSymbol: "SOLS",
      shares: 1,
      cashUsd: 0,
      costShare: 0.1,
      cashCostShare: 0,
    });
    await order("NVDA", "proposed");
    await order("JPM", "open");
    await order("XOM", "expired");
    await seed.order(db, {
      meetingId: meeting.id,
      symbol: "XOM",
      side: "buy",
      quantity: 1,
      limitPrice: 100,
      placedFor: "2026-05-29",
      validUntil: "2026-06-03",
      status: "open",
    });

    expect(
      await bookSymbols(db, { firstMeeting: FRIDAY_BEFORE, now: THURSDAY }),
    ).toEqual([
      { symbol: BENCHMARK_SYMBOL, since: "2026-06-01" },
      { symbol: "AAPL", since: "2026-06-02" },
      { symbol: "HON", since: "2026-06-05" },
      { symbol: "JPM", since: "2026-06-03" },
      { symbol: "MSFT", since: "2026-06-04" },
      { symbol: "NVDA", since: "2026-06-03" },
      { symbol: "SOLS", since: "2026-06-22" },
    ]);
  });
});
