import { asc, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import {
  cashEntries,
  dailyBars,
  dataCorrections,
  dividends,
  instruments,
  marketCoverage,
  splits,
} from "../fund-schema.ts";
import { storedPriceStarts } from "./book-symbols.ts";

const BEFORE = "0004_transcript_chunks";
const MEETING = "00000000-0000-4000-8000-000000000001";
const FILLED = "00000000-0000-4000-8000-000000000002";
const EXPIRED = "00000000-0000-4000-8000-000000000003";

const STOCKS = ["BKNG", "TMUS", "MSFT", "NVDA"];
const PRICED = [...STOCKS, "^GSPC", "GBPUSD=X"];

const instrumentsSql = `
insert into instruments (symbol, kind, name) values
  ('^GSPC', 'benchmark', 'S&P 500'),
  ('GBPUSD=X', 'fx', 'GBP/USD'),
  ${STOCKS.map((symbol) => `('${symbol}', 'stock', '${symbol} Inc.')`).join(",\n  ")};`;

/** Of every symbol: a close of 2015, and one a day from 2026-11-25 to 2026-12-04; the index's close is 6,800 plus the day of the month. */
const pricesSql = PRICED.map(
  (symbol) => `
insert into daily_bars (symbol, date, open, high, low, close, adj_close, volume, source, fetched_at)
  select '${symbol}', d::date, 100, 100, 100, ${symbol === "^GSPC" ? "6800 + extract(day from d)" : "100"}, 100, 1000, 'yahoo', '2026-12-04T22:00:00Z'
  from (select '2015-01-02'::date as d union all select generate_series('2026-11-25'::date, '2026-12-04'::date, '1 day')::date) as days;
insert into dividends (symbol, ex_date, amount, source, fetched_at) values
  ('${symbol}', '2026-12-03', 0.25, 'yahoo', '2026-12-04T22:00:00Z'),
  ('${symbol}', '2026-12-04', 0.25, 'yahoo', '2026-12-04T22:00:00Z');
insert into splits (symbol, date, numerator, denominator, source, fetched_at) values ('${symbol}', '2020-08-31', 4, 1, 'yahoo', '2026-12-04T22:00:00Z');
insert into market_coverage (symbol, fetched_from, fetched_through, fetched_at) values ('${symbol}', '2015-01-02', '2026-12-04', '2026-12-04T22:00:00Z');`,
).join("");

/**
 * A fund like the one in production before the migration: the starting
 * deposit, made before the open of its date; a buy of BKNG filled on
 * 2026-12-04, a buy of TMUS that expired unfilled, a correction of a symbol
 * the seats only looked up, and the closes of everything the seats read.
 */
const PRODUCTION_LIKE = `
${instrumentsSql}
insert into meetings (id, date, status) values ('${MEETING}', '2026-12-02', 'closed');
insert into cash_entries (date, kind, amount_usd, dedupe_key, created_at) values
  ('2026-12-02', 'deposit', 26082.42, 'deposit', '2026-12-02T09:54:30Z');
insert into orders (id, meeting_id, symbol, side, quantity, limit_price, placed_for, valid_until, unfilled_plan, rationale, status) values
  ('${FILLED}', '${MEETING}', 'BKNG', 'buy', 1, 5000, '2026-12-03', '2026-12-05', 'Wait.', 'Buy.', 'filled'),
  ('${EXPIRED}', '${MEETING}', 'TMUS', 'buy', 10, 200, '2026-12-02', '2026-12-03', 'Wait.', 'Buy.', 'expired');
insert into fills (order_id, symbol, side, quantity, price, fee, filled_on) values
  ('${FILLED}', 'BKNG', 'buy', 1, 4990, 1, '2026-12-04');
insert into data_corrections (kind, symbol, date, field, raw_value, corrected_value, basis, author) values
  ('bar', 'MSFT', '2026-11-27', 'close', '100', '101', 'The exchange''s close.', 'analyst-tech');
insert into journal_entries (date, symbol, kind, summary, rationale) values
  ('2026-11-27', 'MSFT', 'correction', 'MSFT bar 2026-11-27 close', 'The exchange''s close.');
${pricesSql}
`;

describe("the migration that keeps only the market data the book reads", () => {
  let db: TestDb;
  beforeAll(async () => {
    db = await createTestDb({
      before: {
        through: BEFORE,
        seed: async (client) => {
          await client.exec(PRODUCTION_LIKE);
        },
      },
    });
  });
  afterAll(async () => {
    await db.close();
  });

  it("buys the benchmark with the deposit at the close before it was made", async () => {
    const [deposit] = await db.select().from(cashEntries);
    expect(deposit).toMatchObject({
      benchmarkPrice: 6801,
      benchmarkPricedAt: new Date("2026-12-02T09:54:30Z"),
    });
    expect(deposit.benchmarkShares).toBeCloseTo(26_082.42 / 6801, 12);
  });

  it("keeps the closes of a held stock from its first fill and of the benchmark from the deposit, and nothing else", async () => {
    expect(Object.fromEntries(await storedPriceStarts(db))).toEqual({
      BKNG: "2026-12-04",
      "^GSPC": "2026-12-02",
    });
    const columns = await db.pool.query(
      "select column_name from information_schema.columns where table_name = 'daily_bars' order by ordinal_position",
    );
    expect(columns.rows).toEqual([
      { column_name: "symbol" },
      { column_name: "date" },
      { column_name: "close" },
    ]);
    expect(
      await db
        .select()
        .from(dailyBars)
        .orderBy(asc(dailyBars.symbol), asc(dailyBars.date)),
    ).toEqual([
      { symbol: "BKNG", date: "2026-12-04", close: 100 },
      { symbol: "^GSPC", date: "2026-12-02", close: 6802 },
      { symbol: "^GSPC", date: "2026-12-03", close: 6803 },
      { symbol: "^GSPC", date: "2026-12-04", close: 6804 },
    ]);
    expect(
      (
        await db
          .select({ symbol: dividends.symbol, exDate: dividends.exDate })
          .from(dividends)
          .orderBy(asc(dividends.symbol), asc(dividends.exDate))
      ).map((row) => `${row.symbol} ${row.exDate}`),
    ).toEqual(["BKNG 2026-12-04", "^GSPC 2026-12-03", "^GSPC 2026-12-04"]);
    expect(await db.select().from(splits)).toEqual([]);
    expect(
      await db
        .select({
          symbol: marketCoverage.symbol,
          fetchedFrom: marketCoverage.fetchedFrom,
          fetchedThrough: marketCoverage.fetchedThrough,
        })
        .from(marketCoverage)
        .orderBy(asc(marketCoverage.symbol)),
    ).toEqual([
      {
        symbol: "BKNG",
        fetchedFrom: "2026-12-04",
        fetchedThrough: "2026-12-04",
      },
      {
        symbol: "^GSPC",
        fetchedFrom: "2026-12-02",
        fetchedThrough: "2026-12-04",
      },
    ]);
    expect(
      (
        await db
          .select({ symbol: instruments.symbol })
          .from(instruments)
          .orderBy(asc(instruments.symbol))
      ).map((row) => row.symbol),
    ).toEqual(["BKNG", "MSFT", "TMUS", "^GSPC"]);
    expect(await db.select().from(dataCorrections)).toHaveLength(1);
  });
});

it("keeps each close as traded on its date, turning back a split after it up to its fetch", async () => {
  const db = await createTestDb({
    before: {
      through: BEFORE,
      seed: async (client) => {
        await client.exec(`
${instrumentsSql}
insert into meetings (id, date, status) values ('${MEETING}', '2026-11-25', 'closed');
insert into cash_entries (date, kind, amount_usd, dedupe_key, created_at) values
  ('2026-11-27', 'deposit', 10000, 'deposit', '2026-11-26T22:00:00Z');
insert into orders (id, meeting_id, symbol, side, quantity, limit_price, placed_for, valid_until, unfilled_plan, rationale, status) values
  ('${FILLED}', '${MEETING}', 'NVDA', 'buy', 1, 200, '2026-11-27', '2026-11-27', 'Wait.', 'Buy.', 'filled');
insert into fills (order_id, symbol, side, quantity, price, fee, filled_on) values
  ('${FILLED}', 'NVDA', 'buy', 1, 200, 1, '2026-11-27');
insert into daily_bars (symbol, date, open, high, low, close, adj_close, volume, source, fetched_at) values
  ('^GSPC', '2026-11-25', 6800, 6800, 6800, 6800, 6800, 1000, 'yahoo', '2026-11-25T22:00:00Z'),
  ('NVDA', '2026-11-27', 100, 100, 100, 100, 100, 1000, 'yahoo', '2026-12-02T22:00:00Z'),
  ('NVDA', '2026-11-30', 200, 200, 200, 200, 100, 1000, 'yahoo', '2026-11-30T22:00:00Z'),
  ('NVDA', '2026-12-01', 100, 100, 100, 100, 100, 1000, 'yahoo', '2026-12-02T22:00:00Z');
insert into splits (symbol, date, numerator, denominator, source, fetched_at) values
  ('NVDA', '2026-12-01', 2, 1, 'yahoo', '2026-12-02T22:00:00Z');`);
      },
    },
  });
  try {
    expect(
      await db
        .select()
        .from(dailyBars)
        .where(sql`${dailyBars.symbol} = 'NVDA'`)
        .orderBy(asc(dailyBars.date)),
    ).toEqual([
      { symbol: "NVDA", date: "2026-11-27", close: 200 },
      { symbol: "NVDA", date: "2026-11-30", close: 200 },
      { symbol: "NVDA", date: "2026-12-01", close: 100 },
    ]);
  } finally {
    await db.close();
  }
});

it("refuses to run when no close of the benchmark is stored before a deposit", async () => {
  await expect(
    createTestDb({
      before: {
        through: BEFORE,
        seed: async (client) => {
          await client.exec(`
${instrumentsSql}
insert into cash_entries (date, kind, amount_usd, dedupe_key, created_at) values
  ('2026-12-02', 'deposit', 26082.42, 'deposit', '2026-12-02T09:54:30Z');`);
        },
      },
    }),
  ).rejects.toThrow(/benchmark/);
});
