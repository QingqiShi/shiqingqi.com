import { describe, expect, it } from "vitest";
import { checkOrder, type OrderBook, type OrderTerms } from "./check-order.ts";

const book: OrderBook = {
  cash: 10_000,
  positions: [
    {
      symbol: "MSFT",
      lots: [
        {
          id: "a",
          openedOn: "2026-10-01",
          sellableOn: "2026-10-31",
          quantity: 10,
          costPerShare: 400,
        },
        {
          id: "b",
          openedOn: "2026-11-10",
          sellableOn: "2026-12-10",
          quantity: 5,
          costPerShare: 420,
        },
      ],
    },
  ],
  instruments: [
    { symbol: "AAPL", kind: "stock" },
    { symbol: "MSFT", kind: "stock" },
    { symbol: "^GSPC", kind: "benchmark" },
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

  it("buys any stock, and nothing that is not a stock", () => {
    expect(codes({ ...buy, symbol: "MSFT" })).toEqual([]);
    expect(codes({ ...buy, symbol: "^GSPC" })).toEqual(["not_a_stock"]);
  });

  it("reserves cash for open buys from any day, with no tolerance, and none for a proposal that can no longer open", () => {
    const withOthers: OrderBook = {
      ...book,
      orders: [
        {
          id: "o1",
          symbol: "MSFT",
          side: "buy",
          quantity: 10,
          limitPrice: 400,
          status: "open",
          open: 10,
        },
        {
          id: "o2",
          symbol: "AAPL",
          side: "buy",
          quantity: 10,
          limitPrice: 300,
          status: "proposed",
          open: 10,
        },
        {
          id: "o3",
          symbol: "AAPL",
          side: "buy",
          quantity: 5,
          limitPrice: 200,
          status: "proposed",
          open: 5,
        },
        {
          id: "o4",
          symbol: "AAPL",
          side: "buy",
          quantity: 99,
          limitPrice: 300,
          status: "vetoed",
          open: 99,
        },
      ],
    };
    // 10,000 less 4,001 for the open buy, with its $1 commission, leaves 5,999.
    expect(codes({ ...buy, quantity: 29 }, withOthers)).toEqual([]);
    const over = checkOrder({ ...buy, quantity: 30 }, withOthers);
    const breaches = over.ok ? [] : over.breaches;
    expect(breaches.map((breach) => breach.code)).toEqual([
      "insufficient_cash",
    ]);
    expect(breaches[0]?.message).toContain("at most 29 shares");
    expect(codes({ ...buy, id: "o1", quantity: 49 }, withOthers)).toEqual([]);
  });

  it("reserves cash and shares only for the part of an open order that has not filled", () => {
    const partly: OrderBook = {
      ...book,
      cash: 2_000,
      orders: [
        {
          id: "b1",
          symbol: "AAPL",
          side: "buy",
          quantity: 10,
          limitPrice: 200,
          status: "open",
          open: 4,
        },
        {
          id: "s1",
          symbol: "MSFT",
          side: "sell",
          quantity: 8,
          limitPrice: 450,
          status: "open",
          open: 3,
        },
      ],
    };
    // The 4 shares still open reserve $801; $1,199 is free.
    expect(codes({ ...buy, quantity: 5 }, partly)).toEqual([]);
    expect(codes({ ...buy, quantity: 6 }, partly)).toEqual([
      "insufficient_cash",
    ]);
    // 3 of the 10 sellable MSFT are in the open sell.
    expect(codes({ ...sell, quantity: 7 }, partly)).toEqual([]);
    expect(codes({ ...sell, quantity: 8 }, partly)).toEqual([
      "shares_not_sellable",
    ]);
  });

  it("denies a buy that the cash covers only when the commission is left out", () => {
    // 50 × $200 is all of the $10,000; the $1 commission does not fit.
    const result = checkOrder({ ...buy, quantity: 50 }, book);
    const breaches = result.ok ? [] : result.breaches;
    expect(breaches.map((breach) => breach.code)).toEqual([
      "insufficient_cash",
    ]);
    expect(breaches[0]?.message).toContain("$10,001.00");
    expect(breaches[0]?.message).toContain("at most 49 shares");
  });

  it("sells only shares past the 30-day minimum holding period and not in other sells", () => {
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
          symbol: "MSFT",
          side: "sell",
          quantity: 6,
          limitPrice: 450,
          status: "open",
          open: 6,
        },
      ],
    };
    expect(codes({ ...sell, quantity: 4 }, reserved)).toEqual([]);
    expect(codes({ ...sell, quantity: 5 }, reserved)).toEqual([
      "shares_not_sellable",
    ]);
  });
});
