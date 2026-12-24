import type {
  cashEntries,
  confirmedSplits,
  fills,
  fileVersions,
  instruments,
  tradeLogEntries,
  teamSessions,
  orders,
  messageLogEntries,
  reminders,
  agents,
  spinOffs,
} from "./fund-schema.ts";

export type Agent = typeof agents.$inferSelect;
export type MessageLogEntry = typeof messageLogEntries.$inferSelect;
export type FileVersion = typeof fileVersions.$inferSelect;
export type Reminder = typeof reminders.$inferSelect;
export type Instrument = typeof instruments.$inferSelect;
export type CashEntry = typeof cashEntries.$inferSelect;
export type Order = typeof orders.$inferSelect;
export type Fill = typeof fills.$inferSelect;
export type TradeLogEntry = typeof tradeLogEntries.$inferSelect;
export type TeamSession = typeof teamSessions.$inferSelect;
export type ConfirmedSplit = typeof confirmedSplits.$inferSelect;
export type SpinOff = typeof spinOffs.$inferSelect;

/** One trading day, with prices as traded on its date, in USD. */
export interface Bar {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  adjClose: number;
  volume: number;
}

/** The close of one trading day, as traded on its date, in USD: the book reads nothing else of a trading day. */
export type Close = Pick<Bar, "date" | "close">;

/** Closes of each symbol, oldest first. */
export type ClosesBySymbol = ReadonlyMap<string, readonly Close[]>;

/** A split of `numerator` new shares for `denominator` old ones, effective from the open of `date`. */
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
  /** The day the company pays it. Absent while the source has not given it. */
  payDate?: string;
}

/** Shares that the fund still owns, from one buy fill or from a spin-off on such shares. */
export interface Lot {
  /** Unique in the position. For a lot that came from a spin-off, it names the spin-off and the parent lot. */
  id: string;
  openedOn: string;
  /** The first date the lot may be sold: `openedOn` plus the minimum holding period. */
  sellableOn: string;
  quantity: number;
  /** The cost of one share in USD, including its part of the commission, adjusted for any split since the fill. */
  costPerShare: number;
  /** Set when this lot came from a spin-off on shares of `parent`. It keeps the dates of the parent's lot. */
  spinOff?: { parent: string; date: string };
}

export interface Position {
  symbol: string;
  quantity: number;
  /** Shares in lots that are sellable on the date of the portfolio, because their minimum holding period has ended. */
  sellableQuantity: number;
  cost: number;
  /** Oldest first. */
  lots: Lot[];
}

/** The fund on one date, computed only from its fills, splits, spin-offs and cash entries. In USD. */
export interface Portfolio {
  asOf: string;
  cash: number;
  /** After commissions. */
  realisedPnl: number;
  /** Dividends the user recorded, after the withholding tax. */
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
   * Splits in the price data that the user has not confirmed, up to the date
   * of the portfolio. The shares and lots are still the ones from before the
   * split. `marketValue` counts the shares in the units of the price.
   */
  unconfirmedSplits: Split[];
}

export interface ValuedPortfolio extends Omit<Portfolio, "positions"> {
  nav: number;
  cashWeightPct: number;
  positions: ValuedPosition[];
}
