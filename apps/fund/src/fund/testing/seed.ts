import type { FundDb } from "#src/db/types.ts";
import {
  dailyBars,
  dividends,
  instruments,
  meetings,
  orders,
  splits,
} from "../fund-schema.ts";
import { upsertInstruments } from "../market/upsert-instruments.ts";
import type { Meeting, Order } from "../types.ts";

const TEST_STOCKS = [
  "AAPL",
  "NVDA",
  "MSFT",
  "HON",
  "WDC",
  "SNDK",
  "INTC",
  "JPM",
  "XOM",
  "BRK-B",
  "BF-B",
];

let seededMeetings = 0;

/** Test data, written straight to the tables as a refresh or a meeting would. */
export const seed = {
  /** The benchmark and the stocks the tests trade, as their first orders add them. */
  instruments: async (db: FundDb) => {
    await upsertInstruments(db);
    await db
      .insert(instruments)
      .values(
        TEST_STOCKS.map((symbol) => ({
          symbol,
          kind: "stock" as const,
          name: `${symbol} Inc.`,
          sector: null,
          industry: null,
        })),
      )
      .onConflictDoNothing();
  },

  /** Closes as traded on their dates, as a refresh stores them. */
  closes: async (
    db: FundDb,
    symbol: string,
    closes: readonly (readonly [string, number])[],
  ) => {
    await db
      .insert(dailyBars)
      .values(closes.map(([date, close]) => ({ symbol, date, close })));
  },

  split: async (
    db: FundDb,
    split: {
      symbol: string;
      date: string;
      numerator: number;
      denominator: number;
    },
    fetchedAt = new Date("2026-12-31T23:00:00Z"),
  ) => {
    await db.insert(splits).values({ ...split, source: "test", fetchedAt });
  },

  dividend: async (
    db: FundDb,
    dividend: { symbol: string; exDate: string; amount: number },
    fetchedAt = new Date("2026-12-31T23:00:00Z"),
  ) => {
    await db
      .insert(dividends)
      .values({ ...dividend, source: "test", fetchedAt });
  },

  meeting: async (
    db: FundDb,
    date: string,
    status: Meeting["status"] = "closed",
  ): Promise<Meeting> => {
    // A session begins on its date: an opening at the wall clock would put a
    // past date's session after every fixed `now` the tests use once the real
    // time passes it. Each seeded session opens a millisecond after the last,
    // so that their order stays the order they were seeded in.
    seededMeetings += 1;
    const openedAt = new Date(Date.parse(`${date}T13:00:00Z`) + seededMeetings);
    const [row] = await db
      .insert(meetings)
      .values({ date, status, openedAt })
      .returning();
    return row;
  },

  order: async (
    db: FundDb,
    order: Pick<
      Order,
      | "meetingId"
      | "symbol"
      | "side"
      | "quantity"
      | "limitPrice"
      | "placedFor"
      | "validUntil"
    > &
      Partial<Order>,
  ): Promise<Order> => {
    const [row] = await db
      .insert(orders)
      .values({
        status: "open",
        unfilledPlan: "Let it lapse and look again.",
        rationale: "A test order.",
        signedBy: "risk",
        signoffVerdict: "approve",
        ...order,
      })
      .returning();
    return row;
  },
};
