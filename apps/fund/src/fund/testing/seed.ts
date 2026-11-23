import type { FundDb } from "#src/db/types.ts";
import {
  dailyBars,
  dividends,
  meetings,
  orders,
  splits,
} from "../fund-schema.ts";
import { upsertInstruments } from "../market/upsert-instruments.ts";
import type { Bar, Meeting, Order } from "../types.ts";

/** Test data, written straight to the tables as a refresh or a meeting would. */
export const seed = {
  instruments: (db: FundDb) => upsertInstruments(db),

  /** Bars whose open, high, low and close are all the close given. */
  closes: async (
    db: FundDb,
    symbol: string,
    closes: readonly (readonly [string, number])[],
    fetchedAt = new Date("2026-12-31T23:00:00Z"),
  ) => {
    const rows = closes.map(([date, close]): Bar & { symbol: string } => ({
      symbol,
      date,
      open: close,
      high: close,
      low: close,
      close,
      adjClose: close,
      volume: 1_000_000,
    }));
    await db
      .insert(dailyBars)
      .values(rows.map((row) => ({ ...row, source: "test", fetchedAt })));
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
    const [row] = await db
      .insert(meetings)
      .values({ date, status })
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
