import { describe, expect, it } from "vitest";
import { checkOrder, type OrderBook, type OrderTerms } from "./check-order.ts";

const MEETING = "meeting-today";

const book: OrderBook = {
  meetingId: MEETING,
  cash: 10_000,
  positions: [
    {
      symbol: "MSFT",
      lots: [
        {
          id: "a",
          openedOn: "2026-10-01",
          unlockOn: "2026-10-31",
          quantity: 10,
          costPerShare: 400,
        },
        {
          id: "b",
          openedOn: "2026-11-10",
          unlockOn: "2026-12-10",
          quantity: 5,
          costPerShare: 420,
        },
      ],
    },
  ],
  instruments: [
    { symbol: "AAPL", kind: "stock", active: true },
    { symbol: "MSFT", kind: "stock", active: true },
    { symbol: "OLD", kind: "stock", active: false },
    { symbol: "^GSPC", kind: "benchmark", active: true },
  ],
  orders: [],
};

const buy: OrderTerms = {
  symbol: "AAPL",
  side: "buy",
  quantity: 10,
  limitPrice: 200,
  placedFor: "2026-11-24",
  validUntil: "2026-11-26",
};
const sell: OrderTerms = {
  ...buy,
  symbol: "MSFT",
  side: "sell",
  limitPrice: 450,
};

const codes = (terms: OrderTerms, against: OrderBook = book) => {
  const result = checkOrder(terms, against);
  return result.ok ? [] : result.breaches.map((breach) => breach.code);
};

describe("checkOrder", () => {
  it("passes an order within every rule", () => {
    expect(checkOrder(buy, book)).toEqual({ ok: true });
    expect(checkOrder(sell, book)).toEqual({ ok: true });
  });

  it("needs a whole quantity above 0, a limit above 0 and a last day on or after the first", () => {
    expect(codes({ ...buy, quantity: 2.5 })).toEqual(["quantity_not_whole"]);
    expect(codes({ ...buy, quantity: 0 })).toEqual(["quantity_not_whole"]);
    expect(codes({ ...buy, limitPrice: 0 })).toEqual(["limit_not_positive"]);
    expect(codes({ ...buy, validUntil: "2026-11-23" })).toEqual([
      "valid_until_before_placed_for",
    ]);
    expect(codes({ ...buy, validUntil: buy.placedFor })).toEqual([]);
  });

  it("buys only active stocks of the universe", () => {
    expect(codes({ ...buy, symbol: "OLD" })).toEqual(["not_in_universe"]);
    expect(codes({ ...buy, symbol: "^GSPC" })).toEqual(["not_in_universe"]);
    expect(codes({ ...buy, symbol: "TSLA.X" })).toEqual(["not_in_universe"]);
  });

  it("counts open buys and buys proposed in this meeting against cash, with no tolerance", () => {
    const withOthers: OrderBook = {
      ...book,
      orders: [
        {
          id: "o1",
          meetingId: "earlier",
          symbol: "MSFT",
          side: "buy",
          quantity: 10,
          limitPrice: 400,
          status: "open",
        },
        {
          id: "o2",
          meetingId: MEETING,
          symbol: "AAPL",
          side: "buy",
          quantity: 10,
          limitPrice: 300,
          status: "proposed",
        },
        {
          id: "o3",
          meetingId: "earlier",
          symbol: "AAPL",
          side: "buy",
          quantity: 99,
          limitPrice: 300,
          status: "proposed",
        },
        {
          id: "o4",
          meetingId: MEETING,
          symbol: "AAPL",
          side: "buy",
          quantity: 99,
          limitPrice: 300,
          status: "vetoed",
        },
      ],
    };
    // 10,000 less 4,001 and 3,001, each with its $1 commission, leaves 2,998.
    expect(codes({ ...buy, quantity: 14 }, withOthers)).toEqual([]);
    const over = checkOrder({ ...buy, quantity: 15 }, withOthers);
    const breaches = over.ok ? [] : over.breaches;
    expect(breaches.map((breach) => breach.code)).toEqual([
      "insufficient_cash",
    ]);
    expect(breaches[0]?.message).toContain("at most 14 shares");
    expect(codes({ ...buy, id: "o2", quantity: 29 }, withOthers)).toEqual([]);
  });

  it("refuses a buy that the cash pays for only without its commission", () => {
    // 50 × $200 is all of the $10,000; the $1 commission does not fit.
    const result = checkOrder({ ...buy, quantity: 50 }, book);
    const breaches = result.ok ? [] : result.breaches;
    expect(breaches.map((breach) => breach.code)).toEqual([
      "insufficient_cash",
    ]);
    expect(breaches[0]?.message).toContain("$10,001.00");
    expect(breaches[0]?.message).toContain("at most 49 shares");
  });

  it("sells only shares past the 30-day hold and not in other sells", () => {
    expect(codes({ ...sell, quantity: 11 })).toEqual(["shares_not_sellable"]);
    expect(
      codes({
        ...sell,
        quantity: 15,
        placedFor: "2026-12-10",
        validUntil: "2026-12-11",
      }),
    ).toEqual([]);
    expect(codes({ ...sell, symbol: "AAPL", quantity: 1 })).toEqual([
      "shares_not_sellable",
    ]);
    const reserved: OrderBook = {
      ...book,
      orders: [
        {
          id: "s1",
          meetingId: "earlier",
          symbol: "MSFT",
          side: "sell",
          quantity: 6,
          limitPrice: 450,
          status: "open",
        },
      ],
    };
    expect(codes({ ...sell, quantity: 4 }, reserved)).toEqual([]);
    expect(codes({ ...sell, quantity: 5 }, reserved)).toEqual([
      "shares_not_sellable",
    ]);
  });
});
