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
  /** Shares that may be sold today. */
  sellableQuantity: number;
  /** The first date a share that is not yet sellable becomes sellable, and the date the last one does. */
  nextSellableOn: string | null;
  lastSellableOn: string | null;
  averageCostText: string;
  lastText: string;
  value: number;
  weightPct: number;
  pnl: number;
  pnlPct: number;
  /** A split of the data waits for the user's confirmation; the shares and the cost per share are still the ones before it. */
  unconfirmedSplit: "split" | "reverse" | null;
  /** Set when a spin-off on shares of `parent` gave shares of this stock. */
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
  /** The fill form with what was recorded, for the user to change it. */
  edit: FillEdit | null;
}

export interface LotView {
  key: string;
  symbol: string;
  quantity: number;
  openedOn: string;
  /** The first date the lot may be sold. */
  sellableOn: string;
  sellable: boolean;
  costText: string;
  /** Set when a spin-off on shares of this parent gave the lot; `openedOn` is then the date of the parent's lot. */
  spinOffParent: string | null;
}

export interface PortfolioView {
  positions: PositionView[];
  /** Every lot the fund holds, the next to become sellable first. */
  lots: LotView[];
  openOrders: OrderView[];
  /** Newest first. */
  fills: FillView[];
  /** Every stock the fund has held, for the user to enter a dividend of. */
  everHeld: { symbol: string; name: string }[];
  /** The dividends of the data that wait, which the dividend form compares an entry with. */
  waitingDividends: DataDividend[];
  /** The unconfirmed splits of the data, which the split form compares an entry with. */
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
