import { describe, expect, it } from "vitest";
import {
  checkPurchase,
  type PurchaseBook,
  type PurchaseTerms,
} from "./check-purchase.ts";

const ownCase = (mainRisk: string) => ({
  decision: "own" as const,
  bearCase: "[made-up] Demand could fall.",
  bearAnswer: "[made-up] The orders are booked.",
  mainRisk,
});

// NAV $100,000, so the purchase limit of 40% is $40,000 and one main risk may take $60,000.
const book: PurchaseBook = {
  nav: 100_000,
  limitPct: 40,
  cases: new Map([
    ["ACME", ownCase("rates")],
    ["GLOBX", ownCase("rates")],
    ["INITECH", ownCase("china-demand")],
  ]),
  holdings: [{ symbol: "GLOBX", quantity: 100, value: 30_000 }],
  openBuys: [{ symbol: "GLOBX", open: 10, limitPrice: 290 }],
};

const buy: PurchaseTerms = { symbol: "ACME", quantity: 100, limitPrice: 100 };

const WITHHELD = "[withheld]";
const check = (
  terms: PurchaseTerms,
  against: PurchaseBook = book,
  shown = true,
) => checkPurchase(terms, against, { shown, withheldLine: WITHHELD });
const codes = (terms: PurchaseTerms, against: PurchaseBook = book) =>
  check(terms, against).map((breach) => breach.code);

describe("checkPurchase", () => {
  it("passes a buy of an owned case within both limits", () => {
    expect(codes(buy)).toEqual([]);
  });

  it("buys only a stock whose current case says own", () => {
    expect(codes({ ...buy, symbol: "NOCASE" })).toEqual(["no_own_case"]);
    const watched = new Map(book.cases).set("ACME", {
      ...ownCase("rates"),
      decision: "watch",
    });
    expect(codes(buy, { ...book, cases: watched })).toEqual(["no_own_case"]);
  });

  it("needs a bear case and its answer for a new holding, not for one the fund holds", () => {
    const noBear = new Map(book.cases)
      .set("ACME", { ...ownCase("rates"), bearAnswer: null })
      .set("GLOBX", { ...ownCase("rates"), bearCase: "" });
    expect(codes(buy, { ...book, cases: noBear })).toEqual(["no_bear_case"]);
    expect(
      codes(
        { ...buy, symbol: "GLOBX", quantity: 1 },
        { ...book, cases: noBear },
      ),
    ).toEqual([]);
  });

  it("keeps one stock within the purchase limit, valuing its shares at the limit price with its open buys", () => {
    // GLOBX: 100 held at a $300 limit is $30,000, plus $2,900 of open buys; 23 more at $300 reach $39,800.
    const globx = { symbol: "GLOBX", quantity: 23, limitPrice: 300 };
    expect(codes(globx)).toEqual([]);
    const over = check({ ...globx, quantity: 24 });
    expect(over.map((breach) => breach.code)).toEqual(["above_purchase_limit"]);
    expect(over[0]?.message).toContain("at most 23 shares");
  });

  it("keeps the stocks that share a main risk within 60%", () => {
    // Rates: GLOBX $30,000 held and $2,900 in open buys. ACME may add $27,100: 271 shares at $100.
    const rates: PurchaseBook = { ...book, limitPct: 60 };
    expect(codes({ ...buy, quantity: 271 }, rates)).toEqual([]);
    const over = check({ ...buy, quantity: 272 }, rates);
    expect(over.map((breach) => breach.code)).toEqual([
      "above_main_risk_limit",
    ]);
    expect(over[0]?.message).toContain("ACME, GLOBX");
    expect(over[0]?.message).toContain("at most 271 shares");
    // Another main risk does not count against rates.
    expect(
      codes({ symbol: "INITECH", quantity: 400, limitPrice: 100 }, rates),
    ).toEqual([]);
  });

  it("gives no held amount while the holdings are withheld", () => {
    const [withheld] = check(
      { symbol: "GLOBX", quantity: 24, limitPrice: 300 },
      book,
      false,
    );
    expect(withheld.code).toBe("above_purchase_limit");
    expect(withheld.message).toContain(WITHHELD);
    expect(withheld.message).not.toMatch(/32,900|40,100|23 shares/);
  });
});
