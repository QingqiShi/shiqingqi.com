import { instrumentOf } from "../ledger/instrument-of.ts";
import { formatPrice, formatUsd } from "../orders/format-price.ts";
import type { Split } from "../types.ts";
import type { FundNow } from "./load-fund-state.ts";

export interface PositionView {
  symbol: string;
  name: string;
  quantity: number;
  /** The shares by the first date they can be sold, the soonest first; `from` is null for the shares that can be sold today. Lots that share a date are one entry. */
  sellable: SellableShares[];
  averageCostText: string;
  lastText: string;
  value: number;
  weightPct: number;
  pnl: number;
  pnlPct: number;
  /** The price data has a split that the user has not confirmed. The shares and the cost per share are still the ones from before the split. */
  unconfirmedSplit: "split" | "reverse" | null;
  /** The fund held some of the shares at its start: they cost their close before the start (`FundStart`). */
  heldAtStart: boolean;
  /** Set when this stock's shares came from a spin-off on shares of `parent`. */
  fromSpinOff: { parent: string; date: string } | null;
}

export interface SellableShares {
  quantity: number;
  from: string | null;
}

function splitKind(
  split: Pick<Split, "numerator" | "denominator"> | undefined,
): PositionView["unconfirmedSplit"] {
  if (split === undefined) return null;
  return split.numerator < split.denominator ? "reverse" : "split";
}

function sellableByDate(
  lots: readonly { quantity: number; sellableOn: string }[],
  today: string,
): SellableShares[] {
  const byDate = new Map<string | null, number>();
  for (const lot of lots.toSorted((a, b) =>
    a.sellableOn.localeCompare(b.sellableOn),
  )) {
    const from = lot.sellableOn <= today ? null : lot.sellableOn;
    byDate.set(from, (byDate.get(from) ?? 0) + lot.quantity);
  }
  return [...byDate].map(([from, quantity]) => ({ quantity, from }));
}

/** The positions at the last closes, the largest first. */
export function positionViews(state: FundNow): PositionView[] {
  const instrumentFor = instrumentOf(state.instruments);
  const baseDate = state.start?.baseDate;
  return state.portfolio.positions
    .map((position): PositionView => {
      const instrument = instrumentFor(position.symbol);
      return {
        symbol: position.symbol,
        name: instrument.name,
        quantity: position.quantity,
        sellable: sellableByDate(position.lots, state.today),
        averageCostText: formatUsd(
          position.lots.reduce(
            (sum, lot) => sum + lot.quantity * lot.costPerShare,
            0,
          ) / position.quantity,
        ),
        lastText: position.price === null ? "—" : formatPrice(position.price),
        value: position.marketValue,
        weightPct: position.weightPct,
        pnl: position.unrealisedPnl,
        pnlPct:
          position.cost === 0
            ? 0
            : (position.unrealisedPnl / position.cost) * 100,
        unconfirmedSplit: splitKind(position.unconfirmedSplits.at(0)),
        heldAtStart:
          baseDate !== undefined &&
          position.lots.some((lot) => lot.openedOn <= baseDate),
        fromSpinOff: position.lots.find((lot) => lot.spinOff)?.spinOff ?? null,
      };
    })
    .sort((a, b) => b.value - a.value);
}
