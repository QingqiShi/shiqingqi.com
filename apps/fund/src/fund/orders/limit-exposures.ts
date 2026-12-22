import {
  exposureOf,
  MAIN_RISK_LIMIT_PCT,
  type PurchaseBook,
} from "./check-purchase.ts";

/** What the fund has under one purchase limit, as the checks of a buy count it (`exposureOf`). USD. */
export interface LimitExposure {
  kind: "risk" | "stock";
  /** The main risk or the stock's symbol; null for the stocks whose cases name no main risk, which no limit applies to. */
  name: string | null;
  symbols: string[];
  /** The holdings at the latest close plus the open buys at their limit prices. */
  value: number;
  /** `value` as a percent of the net asset value at the latest close; null when that is not above 0. */
  pct: number | null;
  /** The most that `pct` may be after a buy. */
  limitPct: number;
}

/**
 * The fund's exposure to each main risk and in each stock, the largest first
 * in each group and the stocks without a main risk last, and the one that has used most of its own limit. A stock
 * counts under the main risk of its newest version that names one.
 */
export function limitExposures(book: PurchaseBook): {
  risks: LimitExposure[];
  stocks: LimitExposure[];
  nearest: LimitExposure | null;
} {
  const symbols = [
    ...new Set(
      [...book.holdings, ...book.openBuys].map(({ symbol }) => symbol),
    ),
  ].toSorted();
  const exposures = (
    kind: LimitExposure["kind"],
    limitPct: number,
    nameOf: (symbol: string) => string | null,
  ): LimitExposure[] =>
    [...Map.groupBy(symbols, nameOf)]
      .map(([name, members]) => {
        const value = members.reduce(
          (sum, symbol) => sum + exposureOf(symbol, null, book),
          0,
        );
        return {
          kind,
          name,
          symbols: members,
          value,
          pct: book.nav > 0 ? (value / book.nav) * 100 : null,
          limitPct,
        };
      })
      .toSorted(
        (a, b) =>
          Number(a.name === null) - Number(b.name === null) ||
          b.value - a.value,
      );
  const risks = exposures(
    "risk",
    MAIN_RISK_LIMIT_PCT,
    (symbol) => book.mainRisks.get(symbol) ?? null,
  );
  const stocks = exposures("stock", book.limitPct, (symbol) => symbol);
  const usedOf = ({ pct, limitPct }: LimitExposure) => (pct ?? 0) / limitPct;
  const nearest =
    [...risks, ...stocks]
      .filter(({ name, pct }) => name !== null && pct !== null)
      .toSorted((a, b) => usedOf(b) - usedOf(a))
      .at(0) ?? null;
  return { risks, stocks, nearest };
}
