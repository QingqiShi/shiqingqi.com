import type { Portfolio, ValuedPortfolio, ValuedPosition } from "../types.ts";
import { lotUnitsFactor } from "./lot-units-factor.ts";
import type { LedgerSplit } from "./replay-ledger.ts";
import { roundCents } from "./round-cents.ts";

export interface PriceOn {
  /** USD per share, as traded on `date`. */
  price: number;
  date: string;
}

export interface ValuationSplits {
  /** The splits the book replayed: the user's confirmed ones. */
  confirmed: readonly LedgerSplit[];
  /** Unconfirmed splits of the data on held shares. */
  unconfirmed: readonly LedgerSplit[];
}

/**
 * Values each position at its price. A price is in the share units of its
 * date. When the book counts a lot's shares in other units, the lot is
 * valued at its shares times the ratio between the two units. For example,
 * while a split waits for the user, the lot is valued at its old shares
 * times the ratio times the new price. A position with no price is valued
 * at its cost. An example is the new company of a spin-off before its first
 * close is stored.
 */
export function valueAtPrices(
  portfolio: Portfolio,
  priceOf: (symbol: string) => PriceOn | undefined,
  splits: ValuationSplits = { confirmed: [], unconfirmed: [] },
): ValuedPortfolio {
  const priced = portfolio.positions.map((position) => {
    const unconfirmedSplits = splits.unconfirmed.filter(
      (split) =>
        split.symbol === position.symbol &&
        split.date <= portfolio.asOf &&
        position.lots.some((lot) => lot.openedOn < split.date),
    );
    const found = priceOf(position.symbol);
    if (found === undefined) {
      return {
        position,
        price: null,
        date: null,
        marketValue: position.cost,
        lotValues: position.lots.map((lot) =>
          roundCents(lot.quantity * lot.costPerShare),
        ),
        unconfirmedSplits,
      };
    }
    const { price, date } = found;
    const context = { ...splits, priceDate: date, asOf: portfolio.asOf };
    const lotShares = position.lots.map(
      (lot) =>
        lot.quantity * lotUnitsFactor(position.symbol, lot.openedOn, context),
    );
    const shares = lotShares.reduce((sum, lot) => sum + lot, 0);
    return {
      position,
      price,
      date,
      marketValue: roundCents(shares * price),
      lotValues: lotShares.map((lot) => roundCents(lot * price)),
      unconfirmedSplits,
    };
  });
  const nav = roundCents(
    priced.reduce((sum, p) => sum + p.marketValue, portfolio.cash),
  );
  const weightOf = (value: number) => (nav === 0 ? 0 : (value / nav) * 100);
  const positions: ValuedPosition[] = priced.map(
    ({ position, price, date, marketValue, lotValues, unconfirmedSplits }) => ({
      ...position,
      price,
      priceDate: date,
      marketValue,
      lotValues,
      weightPct: weightOf(marketValue),
      unrealisedPnl: roundCents(marketValue - position.cost),
      unconfirmedSplits,
    }),
  );
  return {
    ...portfolio,
    nav,
    cashWeightPct: weightOf(portfolio.cash),
    positions,
  };
}
