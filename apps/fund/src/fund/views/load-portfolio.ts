import { count } from "drizzle-orm";
import "server-only";
import type { FundDb } from "#src/db/types.ts";
import { orders } from "../fund-schema.ts";
import { instrumentOf } from "../ledger/instrument-of.ts";
import { loadWaitingDividends } from "../ledger/load-waiting-dividends.ts";
import { formatPrice } from "../orders/format-price.ts";
import { statusNowIn } from "../orders/status-now.ts";
import type { Split } from "../types.ts";
import type { DataDividend } from "../ui/dividend-form.tsx";
import type { DataSplit } from "../ui/own-split-form.tsx";
import { loadFillEdits, type FillEdit } from "./load-fill-edits.ts";
import type { FundState } from "./load-fund-state.ts";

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
  /** Set when this stock's shares came from a spin-off on shares of `parent`. */
  fromSpinOff: { parent: string; date: string } | null;
}

export interface SellableShares {
  quantity: number;
  from: string | null;
}

export interface FillView {
  id: string;
  filledOn: string;
  side: "buy" | "sell";
  quantity: number;
  symbol: string;
  name: string;
  priceText: string;
  /** The commission paid, in USD. */
  fee: number;
  /** The fill form, filled in with the recorded values, for the user to change the fill. */
  edit: FillEdit | null;
}

export interface PortfolioView {
  positions: PositionView[];
  /** True when the fund still holds shares that it held at its start: their cost is their close before the start (`FundStart`). */
  heldAtStart: boolean;
  /** How many orders are open, as the Desk lists them. */
  openOrders: number;
  /** Newest first. */
  fills: FillView[];
  /** Every stock the fund has held, for the user to choose when entering a dividend. */
  everHeld: { symbol: string; name: string }[];
  /** The dividends in the data that the user has not recorded yet. The dividend form compares an entry with them. */
  waitingDividends: DataDividend[];
  /** The splits in the data that the user has not confirmed. The split form compares an entry with them. */
  unconfirmedSplits: DataSplit[];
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

/** The positions, the number of open orders and the fills, ready for the Portfolio tab. */
export async function loadPortfolio(
  db: FundDb,
  state: FundState,
): Promise<PortfolioView> {
  const instrumentFor = instrumentOf(state.instruments);
  const positions = state.portfolio.positions
    .map((position): PositionView => {
      const instrument = instrumentFor(position.symbol);
      return {
        symbol: position.symbol,
        name: instrument.name,
        quantity: position.quantity,
        sellable: sellableByDate(position.lots, state.today),
        averageCostText: formatPrice(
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
        fromSpinOff: position.lots.find((lot) => lot.spinOff)?.spinOff ?? null,
      };
    })
    .sort((a, b) => b.value - a.value);

  const [{ openOrders }] = await db
    .select({ openOrders: count() })
    .from(orders)
    .where(statusNowIn(["open"], state.today));

  const fillEdits = await loadFillEdits(db, {
    today: state.today,
    instruments: state.instruments,
  });

  const everHeld = [
    ...new Set([
      ...state.fills.map((fill) => fill.symbol),
      ...state.spinOffs.map((spinOff) => spinOff.newSymbol),
    ]),
  ]
    .sort()
    .map((symbol) => ({ symbol, name: instrumentFor(symbol).name }));

  const { start } = state;
  return {
    positions,
    heldAtStart:
      start !== null &&
      state.portfolio.positions.some((position) =>
        position.lots.some((lot) => lot.openedOn <= start.baseDate),
      ),
    everHeld,
    waitingDividends: (
      await loadWaitingDividends(db, { asOf: state.today })
    ).map(({ symbol, exDate, shares, gross }) => ({
      symbol,
      exDate,
      shares,
      gross,
    })),
    unconfirmedSplits: state.unconfirmedSplits.map(
      ({ symbol, date, numerator, denominator }) => ({
        symbol,
        date,
        numerator,
        denominator,
      }),
    ),
    openOrders,
    fills: state.fills
      .map((fill) => ({
        id: fill.id,
        filledOn: fill.filledOn,
        side: fill.side,
        quantity: fill.quantity,
        symbol: fill.symbol,
        name: instrumentFor(fill.symbol).name,
        priceText: formatPrice(fill.price),
        fee: fill.fee,
        edit: fillEdits.get(fill.id) ?? null,
      }))
      .reverse(),
  };
}
