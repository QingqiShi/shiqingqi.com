import { TRADING_TERMS } from "../trading-terms.ts";
import type {
  CashEntry,
  Fill,
  Lot,
  Position,
  SpinOff,
  Split,
} from "../types.ts";
import { addDays } from "./add-days.ts";
import { roundCents } from "./round-cents.ts";

export type LedgerFill = Pick<
  Fill,
  "id" | "symbol" | "side" | "quantity" | "price" | "fee" | "filledOn"
> & { createdAt?: Date };

export type LedgerSplit = Pick<
  Split,
  "symbol" | "date" | "numerator" | "denominator"
>;

export type LedgerCashEntry = Pick<CashEntry, "date" | "kind" | "amountUsd"> &
  Partial<Pick<CashEntry, "taxWithheldUsd">>;

export type LedgerSpinOff = Pick<
  SpinOff,
  | "parentSymbol"
  | "date"
  | "newSymbol"
  | "shares"
  | "cashUsd"
  | "costShare"
  | "cashCostShare"
>;

export interface LedgerState {
  cash: number;
  realisedPnl: number;
  /** Dividends after the withholding tax: the cash they brought. */
  dividends: number;
  dividendTaxWithheld: number;
  /** Commissions paid on every fill. */
  fees: number;
  /** Open lots of each symbol, oldest first. */
  lots: Map<string, Lot[]>;
}

/** What a split did to a position. */
export interface SplitOutcome {
  symbol: string;
  date: string;
  sharesBefore: number;
  sharesAfter: number;
  /** The fractional share the split left over, removed and paid as cash. */
  fractionalShares: number;
}

const EPSILON = 1e-9;

/** Oldest first. Fills of one day keep the order in which they were recorded. */
export function compareFills(a: LedgerFill, b: LedgerFill): number {
  if (a.filledOn !== b.filledOn) return a.filledOn < b.filledOn ? -1 : 1;
  const created = (a.createdAt?.getTime() ?? 0) - (b.createdAt?.getTime() ?? 0);
  if (created !== 0) return created;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function applyFill(state: LedgerState, fill: LedgerFill): void {
  const gross = roundCents(fill.quantity * fill.price);
  const lots = state.lots.get(fill.symbol) ?? [];
  state.fees = roundCents(state.fees + fill.fee);
  if (fill.side === "buy") {
    state.cash = roundCents(state.cash - gross - fill.fee);
    lots.push({
      id: fill.id,
      openedOn: fill.filledOn,
      sellableOn: addDays(fill.filledOn, TRADING_TERMS.minHoldDays),
      quantity: fill.quantity,
      costPerShare: (gross + fill.fee) / fill.quantity,
    });
    state.lots.set(fill.symbol, lots);
    return;
  }

  const held = lots.reduce((sum, lot) => sum + lot.quantity, 0);
  if (fill.quantity > held) {
    throw new Error(
      `Fill ${fill.id} sells ${String(fill.quantity)} ${fill.symbol} on ${fill.filledOn}, but the fund holds ${String(held)}.`,
    );
  }
  let left = fill.quantity;
  let soldCost = 0;
  while (left > 0) {
    const lot = lots[0];
    const taken = Math.min(left, lot.quantity);
    soldCost += taken * lot.costPerShare;
    lot.quantity -= taken;
    left -= taken;
    if (lot.quantity === 0) lots.shift();
  }
  const proceeds = roundCents(gross - fill.fee);
  state.cash = roundCents(state.cash + proceeds);
  state.realisedPnl = roundCents(
    state.realisedPnl + proceeds - roundCents(soldCost),
  );
  if (lots.length === 0) state.lots.delete(fill.symbol);
}

/** The whole shares of `shares × ratio`, and the fractional share left over. */
export function splitShares(
  shares: number,
  ratio: number,
): { whole: number; fraction: number } {
  const exact = shares * ratio;
  const whole = Math.floor(exact + EPSILON);
  const fraction = exact - whole;
  return { whole, fraction: fraction > EPSILON ? fraction : 0 };
}

/**
 * Splits the position of the symbol as a broker does. The position gets
 * floor(shares × ratio) whole shares. Each lot keeps its dates and gets the
 * whole part of its own shares × ratio. The remaining shares go one at a
 * time to the lots with the largest fractional part left over, and to the
 * oldest lot first when the parts tie. The fractional parts that no lot
 * received add up to one fraction of a share. That fraction leaves the book
 * and is paid in cash (a `split_cash` entry). Its cost comes from the
 * lots' fractional parts in proportion, and realised profit loses that
 * cost. A position of less than one share ends.
 */
function applySplit(
  state: LedgerState,
  split: LedgerSplit,
): SplitOutcome | null {
  const lots = state.lots.get(split.symbol);
  if (!lots || lots.length === 0) return null;
  const ratio = split.numerator / split.denominator;
  const sharesBefore = lots.reduce((sum, lot) => sum + lot.quantity, 0);
  const { whole, fraction } = splitShares(sharesBefore, ratio);

  const parts = lots.map((lot) => {
    const own = splitShares(lot.quantity, ratio);
    const left = lot.quantity * ratio - own.whole;
    return {
      lot,
      quantity: own.whole,
      left: left > EPSILON ? left : 0,
      costPerNewShare: lot.costPerShare / ratio,
    };
  });
  let toGive = whole - parts.reduce((sum, part) => sum + part.quantity, 0);
  const takers = parts
    .map((part, index) => ({ part, index }))
    .filter(({ part }) => part.left > 0)
    .sort((a, b) =>
      Math.abs(a.part.left - b.part.left) > EPSILON
        ? b.part.left - a.part.left
        : a.index - b.index,
    );
  const extra = new Map<number, number>();
  for (const { index } of takers) {
    if (toGive <= 0) break;
    extra.set(index, 1);
    toGive -= 1;
  }

  const leftShares = parts.reduce((sum, part) => sum + part.left, 0);
  const leftCost = parts.reduce(
    (sum, part) => sum + part.left * part.costPerNewShare,
    0,
  );
  const costPerLeftShare = leftShares > 0 ? leftCost / leftShares : 0;
  const kept: Lot[] = [];
  parts.forEach((part, index) => {
    const quantity = part.quantity + (extra.get(index) ?? 0);
    if (quantity === 0) return;
    const cost =
      part.quantity * part.costPerNewShare +
      (extra.get(index) ?? 0) * costPerLeftShare;
    kept.push({ ...part.lot, quantity, costPerShare: cost / quantity });
  });
  const removedCost = fraction * costPerLeftShare;
  state.realisedPnl = roundCents(state.realisedPnl - roundCents(removedCost));
  if (kept.length === 0) state.lots.delete(split.symbol);
  else state.lots.set(split.symbol, kept);
  return {
    symbol: split.symbol,
    date: split.date,
    sharesBefore,
    sharesAfter: whole,
    fractionalShares: fraction,
  };
}

function applyCashEntry(state: LedgerState, entry: LedgerCashEntry): void {
  state.cash = roundCents(state.cash + entry.amountUsd);
  if (entry.kind === "dividend") {
    state.dividends = roundCents(state.dividends + entry.amountUsd);
    state.dividendTaxWithheld = roundCents(
      state.dividendTaxWithheld + (entry.taxWithheldUsd ?? 0),
    );
  }
  if (entry.kind === "split_cash" || entry.kind === "spin_off_cash") {
    state.realisedPnl = roundCents(state.realisedPnl + entry.amountUsd);
  }
}

/**
 * Spreads `total` whole shares over the lots in proportion to their
 * quantity. Each lot gets the whole part of its share. The remaining
 * shares go one at a time to the lots with the largest remainder, and to
 * the oldest lot first when the remainders tie.
 */
function spreadShares(quantities: readonly number[], total: number): number[] {
  const held = quantities.reduce((sum, quantity) => sum + quantity, 0);
  if (held <= 0) return quantities.map(() => 0);
  const exact = quantities.map((quantity) => (total * quantity) / held);
  const given = exact.map((value) => Math.floor(value + EPSILON));
  let left = total - given.reduce((sum, value) => sum + value, 0);
  const order = exact
    .map((value, index) => ({ left: value - given[index], index }))
    .sort((a, b) =>
      Math.abs(a.left - b.left) > EPSILON ? b.left - a.left : a.index - b.index,
    );
  for (const { index } of order) {
    if (left <= 0) break;
    given[index] += 1;
    left -= 1;
  }
  return given;
}

/**
 * Applies a spin-off at the open of its date. The parent keeps its shares
 * and gives up `costShare` of the cost of each lot. The new shares are
 * spread over the parent's lots in proportion to their quantity, and each
 * new lot keeps the dates of its parent lot. The part `cashCostShare` of
 * the moved cost belongs to the fraction of a share that is paid in cash.
 * That cost leaves the book, so realised profit loses it, and realised
 * profit gains the cash (a `spin_off_cash` entry). The rest of the moved
 * cost goes to the new lots, in proportion to the cost that their parent
 * lots gave.
 */
function applySpinOff(state: LedgerState, spinOff: LedgerSpinOff): void {
  const parentLots = state.lots.get(spinOff.parentSymbol) ?? [];
  const mark = { parent: spinOff.parentSymbol, date: spinOff.date };
  const idOf = (parentLotId: string) =>
    `spin-off:${spinOff.parentSymbol}:${spinOff.date}:${parentLotId}`;
  const newLots: Lot[] = [];
  if (parentLots.length === 0) {
    // Fills recorded late can leave no parent shares at this date. The
    // recorded shares still enter the book, at zero cost, from the spin-off date.
    if (spinOff.shares > 0) {
      newLots.push({
        id: idOf("none"),
        openedOn: spinOff.date,
        sellableOn: addDays(spinOff.date, TRADING_TERMS.minHoldDays),
        quantity: spinOff.shares,
        costPerShare: 0,
        spinOff: mark,
      });
    }
  } else {
    const moved = parentLots.map(
      (lot) => lot.quantity * lot.costPerShare * spinOff.costShare,
    );
    for (const lot of parentLots) {
      lot.costPerShare *= 1 - spinOff.costShare;
    }
    const totalMoved = moved.reduce((sum, cost) => sum + cost, 0);
    const cashCost = totalMoved * spinOff.cashCostShare;
    const sharesCost = totalMoved - cashCost;
    const quantities = spreadShares(
      parentLots.map((lot) => lot.quantity),
      spinOff.shares,
    );
    const receivingCost = moved
      .filter((_, index) => quantities[index] > 0)
      .reduce((sum, cost) => sum + cost, 0);
    parentLots.forEach((lot, index) => {
      const quantity = quantities[index];
      if (quantity === 0) return;
      const cost =
        receivingCost > 0
          ? (sharesCost * moved[index]) / receivingCost
          : (sharesCost * quantity) / spinOff.shares;
      newLots.push({
        id: idOf(lot.id),
        openedOn: lot.openedOn,
        sellableOn: lot.sellableOn,
        quantity,
        costPerShare: cost / quantity,
        spinOff: mark,
      });
    });
    if (spinOff.shares === 0) {
      state.realisedPnl = roundCents(
        state.realisedPnl - roundCents(totalMoved),
      );
    } else {
      state.realisedPnl = roundCents(state.realisedPnl - roundCents(cashCost));
    }
  }
  if (newLots.length > 0) {
    const lots = [...(state.lots.get(spinOff.newSymbol) ?? []), ...newLots];
    // Oldest first, so that a sell takes the oldest lot first.
    lots.sort((a, b) =>
      a.openedOn < b.openedOn ? -1 : a.openedOn > b.openedOn ? 1 : 0,
    );
    state.lots.set(spinOff.newSymbol, lots);
  }
}

/**
 * Where the fund's record starts (`fund-record.ts`): the book at the end of
 * `baseDate` is the fund's initial position. Each lot held then enters the
 * fund at the cost per share given for its id, and the realised profit,
 * dividends, tax and fees count from after `baseDate`.
 */
export interface LedgerStart {
  baseDate: string;
  /** By lot id; a lot not in it keeps its cost. */
  costPerShare: ReadonlyMap<string, number>;
}

function enterFund(state: LedgerState, start: LedgerStart): void {
  state.realisedPnl = 0;
  state.dividends = 0;
  state.dividendTaxWithheld = 0;
  state.fees = 0;
  for (const lots of state.lots.values()) {
    for (const lot of lots) {
      lot.costPerShare = start.costPerShare.get(lot.id) ?? lot.costPerShare;
    }
  }
}

export interface ReplayInput {
  fills: readonly LedgerFill[];
  /** Only the splits that the user confirmed, because the book replays no others. */
  splits: readonly LedgerSplit[];
  /** The spin-offs the user recorded. */
  spinOffs: readonly LedgerSpinOff[];
  cashEntries: readonly LedgerCashEntry[];
  /** Fills, splits, spin-offs and cash entries dated after this are left out. */
  asOf: string;
  /** When set and `asOf` is after its base date, the book is the fund's from that base. */
  start?: LedgerStart | null;
}

/**
 * Replays the book up to the end of `asOf`. On each date, a split and then
 * a spin-off take effect at the open, before the fills of that date. Those
 * fills are in the new share units.
 */
export function replayLedger({
  fills,
  splits,
  spinOffs,
  cashEntries,
  asOf,
  start = null,
}: ReplayInput): { state: LedgerState; splitOutcomes: SplitOutcome[] } {
  const state: LedgerState = {
    cash: 0,
    realisedPnl: 0,
    dividends: 0,
    dividendTaxWithheld: 0,
    fees: 0,
    lots: new Map(),
  };
  type Event =
    | { date: string; rank: 0; entry: LedgerCashEntry }
    | { date: string; rank: 1; split: LedgerSplit }
    | { date: string; rank: 2; spinOff: LedgerSpinOff }
    | { date: string; rank: 3; fill: LedgerFill };
  const sortedFills = fills
    .filter((fill) => fill.filledOn <= asOf)
    .sort(compareFills);
  const events: Event[] = [
    ...cashEntries
      .filter((entry) => entry.date <= asOf)
      .map((entry): Event => ({ date: entry.date, rank: 0, entry })),
    ...splits
      .filter((split) => split.date <= asOf)
      .map((split): Event => ({ date: split.date, rank: 1, split })),
    ...[...spinOffs]
      .filter((spinOff) => spinOff.date <= asOf)
      .sort((a, b) =>
        a.parentSymbol === b.parentSymbol
          ? a.newSymbol < b.newSymbol
            ? -1
            : 1
          : a.parentSymbol < b.parentSymbol
            ? -1
            : 1,
      )
      .map((spinOff): Event => ({ date: spinOff.date, rank: 2, spinOff })),
    ...sortedFills.map((fill): Event => ({
      date: fill.filledOn,
      rank: 3,
      fill,
    })),
  ];
  // The sort is stable, so fills of one day keep the order of `compareFills`.
  events.sort((a, b) =>
    a.date === b.date ? a.rank - b.rank : a.date < b.date ? -1 : 1,
  );
  const splitOutcomes: SplitOutcome[] = [];
  let entered = start === null || asOf <= start.baseDate;
  for (const event of events) {
    if (!entered && start !== null && event.date > start.baseDate) {
      enterFund(state, start);
      entered = true;
    }
    if (event.rank === 0) applyCashEntry(state, event.entry);
    else if (event.rank === 1) {
      const outcome = applySplit(state, event.split);
      if (outcome) splitOutcomes.push(outcome);
    } else if (event.rank === 2) applySpinOff(state, event.spinOff);
    else applyFill(state, event.fill);
  }
  if (!entered && start !== null) enterFund(state, start);
  return { state, splitOutcomes };
}

export function positionsOf(state: LedgerState, asOf: string): Position[] {
  return [...state.lots.entries()]
    .filter(([, lots]) => lots.length > 0)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([symbol, lots]) => ({
      symbol,
      quantity: lots.reduce((sum, lot) => sum + lot.quantity, 0),
      sellableQuantity: lots
        .filter((lot) => lot.sellableOn <= asOf)
        .reduce((sum, lot) => sum + lot.quantity, 0),
      cost: roundCents(
        lots.reduce((sum, lot) => sum + lot.quantity * lot.costPerShare, 0),
      ),
      lots: lots.map((lot) => ({ ...lot })),
    }));
}
