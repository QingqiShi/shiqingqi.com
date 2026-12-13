import { asc } from "drizzle-orm";
import "server-only";
import type { FundDb } from "#src/db/types.ts";
import { orders } from "../fund-schema.ts";
import { instrumentOf } from "../ledger/instrument-of.ts";
import { loadWaitingDividends } from "../ledger/load-waiting-dividends.ts";
import { formatPrice } from "../orders/format-price.ts";
import { statusNowIn } from "../orders/status-now.ts";
import { loadOrderExtras, orderInUnitsNow } from "../trading/get-orders.ts";
import type { Split } from "../types.ts";
import type { DataDividend } from "../ui/dividend-form.tsx";
import type { DataSplit } from "../ui/own-split-form.tsx";
import { loadFillEdits, type FillEdit } from "./load-fill-edits.ts";
import type { FundState } from "./load-fund-state.ts";
import { orderView, type OrderView } from "./order-view.ts";

export interface PositionView {
  symbol: string;
  name: string;
  quantity: number;
  /** Shares that are sellable today. */
  sellableQuantity: number;
  /** The date the first not-yet-sellable lot becomes sellable, and the date the last one does. */
  nextSellableOn: string | null;
  lastSellableOn: string | null;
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

export interface LotView {
  key: string;
  symbol: string;
  quantity: number;
  openedOn: string;
  /** The first date the lot can be sold. */
  sellableOn: string;
  sellable: boolean;
  costText: string;
  /** True when the fund held the lot at its start: `costText` is then the lot's close before the start, not its fill. */
  heldAtStart: boolean;
  /** Set to the parent's symbol when the lot came from a spin-off on shares of that parent. `openedOn` is then the date of the parent's lot. */
  spinOffParent: string | null;
}

export interface PortfolioView {
  positions: PositionView[];
  /** Every lot the fund holds, the earliest sellable date first. */
  lots: LotView[];
  openOrders: OrderView[];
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

/** The positions, the open orders and the fills, ready for the Portfolio tab. */
export async function loadPortfolio(
  db: FundDb,
  state: FundState,
): Promise<PortfolioView> {
  const instrumentFor = instrumentOf(state.instruments);
  const positions = state.portfolio.positions
    .map((position): PositionView => {
      const instrument = instrumentFor(position.symbol);
      const upcomingSellableOns = position.lots
        .filter((lot) => lot.sellableOn > state.today)
        .map((lot) => lot.sellableOn)
        .sort();
      return {
        symbol: position.symbol,
        name: instrument.name,
        quantity: position.quantity,
        sellableQuantity: position.sellableQuantity,
        nextSellableOn: upcomingSellableOns.at(0) ?? null,
        lastSellableOn: upcomingSellableOns.at(-1) ?? null,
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

  const openRows = await db
    .select()
    .from(orders)
    .where(statusNowIn(["open"], state.today))
    .orderBy(asc(orders.validUntil), asc(orders.symbol));

  const lots = state.portfolio.positions
    .flatMap((position) =>
      position.lots.map((lot): LotView => ({
        key: `${position.symbol}:${lot.id}`,
        symbol: position.symbol,
        quantity: lot.quantity,
        openedOn: lot.openedOn,
        sellableOn: lot.sellableOn,
        sellable: lot.sellableOn <= state.today,
        costText: formatPrice(lot.costPerShare),
        heldAtStart:
          state.start !== null && lot.openedOn <= state.start.baseDate,
        spinOffParent: lot.spinOff?.parent ?? null,
      })),
    )
    .sort(
      (a, b) =>
        a.sellableOn.localeCompare(b.sellableOn) ||
        a.symbol.localeCompare(b.symbol),
    );

  const fillEdits = await loadFillEdits(db, {
    today: state.today,
    instruments: state.instruments,
  });

  const openExtras = await loadOrderExtras(
    db,
    openRows.map((order) => order.id),
  );

  const everHeld = [
    ...new Set([
      ...state.fills.map((fill) => fill.symbol),
      ...state.spinOffs.map((spinOff) => spinOff.newSymbol),
    ]),
  ]
    .sort()
    .map((symbol) => ({ symbol, name: instrumentFor(symbol).name }));

  return {
    positions,
    lots,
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
    openOrders: openRows.map((order) =>
      orderView(
        orderInUnitsNow(order, openExtras),
        instrumentFor(order.symbol),
      ),
    ),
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
