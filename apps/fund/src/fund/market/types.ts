import type { ScreenMeasure } from "../runner/runner-tool-inputs.ts";

/**
 * Where the market data comes from. Every value is as the provider gave it,
 * and is plain JSON, so that a test can replay a recorded answer.
 */
export interface MarketProvider {
  /** The name stored as the `source` of each row, such as `yahoo`. */
  source: string;
  /** Daily bars, dividends and splits from the start of `from` (a `YYYY-MM-DD`) to `to`. */
  priceHistory: (
    symbol: string,
    range: { from: string; to: Date },
  ) => Promise<PriceHistory>;
  /** The provider's name, sector and industry for `symbol`; null when it knows no such symbol. */
  profile: (symbol: string) => Promise<InstrumentProfile | null>;
  /** The dates of the latest dividend that `symbol` has declared; null when the provider does not give both. */
  latestDividendDates: (symbol: string) => Promise<DividendDates | null>;
  /** The latest prices of each of `symbols` that the provider knows. */
  quotes: (symbols: readonly string[]) => Promise<LiveQuote[]>;
  /** The stocks listed on the NYSE or Nasdaq that pass `criteria.conditions` now, the largest first, and those that moved by `criteria.moverMovePct` or more in the latest trading session. */
  screen: (criteria: ScreenCriteria) => Promise<MarketScreen>;
}

export interface DividendDates {
  exDate: string;
  payDate: string;
}

/** What a stock must show on one measure: above `above`, below `below`, or between the two. At least one is set. */
export interface ScreenCondition {
  measure: ScreenMeasure;
  above: number | null;
  below: number | null;
}

/** The portfolio manager's conditions for the fund's screen. */
export interface ScreenCriteria {
  /** For the standing list: a stock must pass every one. */
  conditions: ScreenCondition[];
  /** For the movers: the least move in the latest trading session, up or down, in percent. */
  moverMovePct: number;
  /** For the movers: the market value that a stock must be above, in USD; 0 for any. */
  moverMinMarketValueUsd: number;
}

/** A stock on the screen, with the figures that the source gives; null where it gives none. */
export interface ScreenedStock {
  symbol: string;
  name: string;
  marketValueUsd: number | null;
  /** USD per share, at the last trade of the regular session. */
  price: number;
  /** The move in the latest trading session, in percent. */
  movePct: number;
  /** The move over the last 52 weeks, in percent. */
  yearMovePct: number | null;
  trailingPe: number | null;
  forwardPe: number | null;
  /** USD per share. */
  fiftyTwoWeekHigh: number | null;
  /** USD per share. */
  fiftyTwoWeekLow: number | null;
  /** Shares a day. */
  averageDailyVolume3Month: number | null;
  priceToBook: number | null;
  /** USD per share. */
  epsTrailingTwelveMonths: number | null;
}

export interface ScreenList {
  stocks: ScreenedStock[];
  /** How many stocks qualify. It is above `stocks.length` when the provider gave only the first of them. */
  total: number;
}

export interface MarketScreen {
  /** The date of the trading session that the moves are from; null when no stock is listed. */
  sessionDate: string | null;
  /** The stocks that pass the conditions, the largest first. */
  standing: ScreenList;
  /** The stocks that moved by the least move or more, the largest move first. */
  movers: ScreenList;
}

/** A price and the ISO time of the trade it comes from. */
export interface QuotePrice {
  price: number;
  time: string;
}

/** The state of the exchange as the provider reports it: pre-market, regular session or post-market, or closed (overnight, a weekend or a holiday). */
export type MarketState = "pre" | "regular" | "post" | "closed";

/** The latest prices of a symbol: those of its last pre-market, regular and post-market trade, each null when the provider has none. An index has trades only in the regular session. */
export interface LiveQuote {
  symbol: string;
  /** Null when the provider does not say. */
  marketState: MarketState | null;
  pre: QuotePrice | null;
  regular: QuotePrice | null;
  post: QuotePrice | null;
}

export interface InstrumentProfile {
  name: string;
  /** The provider's sector, renamed to the GICS sector that matches it. */
  sector: string | null;
  /** The provider's industry, which is not a GICS sub-industry. */
  industry: string | null;
}

export interface PriceHistory {
  /** The currency that the exchange quotes in, such as `USD`. */
  quoteCurrency: string;
  /** The IANA time zone of the exchange, such as `America/New_York`. */
  timeZone: string;
  /** The current regular session of the exchange: the one in progress, or the next or the last one. */
  regularSession: { start: string; end: string };
  /** Oldest first. `time` is an ISO instant. */
  bars: RawBar[];
  /** Cash per share. `time` is an ISO instant. */
  dividends: { time: string; amount: number }[];
  /** `time` is an ISO instant. */
  splits: { time: string; numerator: number; denominator: number }[];
}

export interface RawBar {
  time: string;
  open: number | null;
  high: number | null;
  low: number | null;
  close: number | null;
  adjClose: number | null;
  volume: number | null;
}
