import type {
  cashEntries,
  confirmedSplits,
  dataCorrections,
  fills,
  fileVersions,
  instruments,
  journalEntries,
  meetings,
  orders,
  recordEntries,
  reminders,
  seats,
  spinOffs,
} from "./fund-schema.ts";

export type Seat = typeof seats.$inferSelect;
export type RecordEntry = typeof recordEntries.$inferSelect;
export type FileVersion = typeof fileVersions.$inferSelect;
export type Reminder = typeof reminders.$inferSelect;
export type Instrument = typeof instruments.$inferSelect;
export type CashEntry = typeof cashEntries.$inferSelect;
export type Order = typeof orders.$inferSelect;
export type Fill = typeof fills.$inferSelect;
export type JournalEntry = typeof journalEntries.$inferSelect;
export type Meeting = typeof meetings.$inferSelect;
export type DataCorrection = typeof dataCorrections.$inferSelect;
export type ConfirmedSplit = typeof confirmedSplits.$inferSelect;
export type SpinOff = typeof spinOffs.$inferSelect;

/** One session, with prices as traded on its date, in USD. */
export interface Bar {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  adjClose: number;
  volume: number;
}

/** The close of one session, as traded on its date, in USD: all the book reads of a session. */
export type Close = Pick<Bar, "date" | "close">;

/** Closes of each symbol, oldest first. */
export type ClosesBySymbol = ReadonlyMap<string, readonly Close[]>;

/** A split of `numerator` new shares for `denominator` old ones, from the open of `date`. */
export interface Split {
  symbol: string;
  date: string;
  numerator: number;
  denominator: number;
}

/** Cash per share, as traded on the ex-date, in USD. */
export interface Dividend {
  symbol: string;
  exDate: string;
  amount: number;
}

/** Shares from one buy fill, or from a spin-off on such shares, that the fund still owns. */
export interface Lot {
  /** Unique in the position. For a lot that a spin-off gave, it names the spin-off and the parent lot. */
  id: string;
  openedOn: string;
  /** The first date the lot may be sold: `openedOn` plus the minimum hold. */
  unlockOn: string;
  quantity: number;
  /** What one share cost, in USD, with its part of the commission, after any split since the fill. */
  costPerShare: number;
  /** Set when a spin-off on shares of `parent` gave this lot: it keeps the dates of the parent's lot. */
  spinOff?: { parent: string; date: string };
}

export interface Position {
  symbol: string;
  quantity: number;
  /** Shares in lots whose lock has ended at the date of the portfolio. */
  unlockedQuantity: number;
  cost: number;
  /** Oldest first. */
  lots: Lot[];
}

/** The fund on one date, from its fills, splits, spin-offs and cash entries alone. USD. */
export interface Portfolio {
  asOf: string;
  cash: number;
  /** After commissions. */
  realisedPnl: number;
  /** Dividends the owner recorded, after the withholding tax. */
  dividends: number;
  dividendTaxWithheld: number;
  /** Commissions paid on every fill. */
  fees: number;
  positions: Position[];
}

export interface ValuedPosition extends Position {
  /**
   * The last close on or before the date of the portfolio, as traded then.
   * Null when no close is stored yet; then `marketValue` is the cost.
   */
  price: number | null;
  priceDate: string | null;
  marketValue: number;
  /** The market value of each lot, in the order of `lots`; each at its cost when there is no price. */
  lotValues: number[];
  weightPct: number;
  unrealisedPnl: number;
  /**
   * Splits of the data, up to the date of the portfolio, that wait for the
   * owner's confirmation. The shares and lots are still the ones before
   * them; `marketValue` is in the units of the price.
   */
  waitingSplits: Split[];
}

export interface ValuedPortfolio extends Omit<Portfolio, "positions"> {
  nav: number;
  cashWeightPct: number;
  positions: ValuedPosition[];
}
