import type { PurchaseBook } from "./check-purchase.ts";

/** What the fund has in the stocks that share one main risk. USD. */
export interface MainRiskExposure {
  /** The main risk that the stocks' cases name; null for stocks whose cases name none. */
  mainRisk: string | null;
  symbols: string[];
  /** The holdings at the latest close plus the open buys at their limit prices. */
  value: number;
  /** `value` as a percent of the net asset value at the latest close; null when that is not above 0. */
  pct: number | null;
}

/**
 * The fund's exposure to each main risk, largest first, as the purchase
 * checks count it: each holding at the latest close and each open buy at
 * its limit price, grouped by the main risk of the stock's newest version
 * that names one. Stocks whose cases name none form one group, with a null
 * main risk, which no limit applies to.
 */
export function mainRiskExposures(book: PurchaseBook): MainRiskExposure[] {
  const valueOf = new Map<string, number>();
  for (const held of book.holdings) {
    valueOf.set(held.symbol, (valueOf.get(held.symbol) ?? 0) + held.value);
  }
  for (const buy of book.openBuys) {
    valueOf.set(
      buy.symbol,
      (valueOf.get(buy.symbol) ?? 0) + buy.open * buy.limitPrice,
    );
  }
  const groups = new Map<string | null, MainRiskExposure>();
  for (const [symbol, value] of valueOf) {
    const mainRisk = book.mainRisks.get(symbol) ?? null;
    const group = groups.get(mainRisk) ?? {
      mainRisk,
      symbols: [],
      value: 0,
      pct: null,
    };
    group.symbols.push(symbol);
    group.value += value;
    groups.set(mainRisk, group);
  }
  return [...groups.values()]
    .map((group) => ({
      ...group,
      symbols: group.symbols.toSorted(),
      pct: book.nav > 0 ? (group.value / book.nav) * 100 : null,
    }))
    .toSorted((a, b) => b.value - a.value);
}
