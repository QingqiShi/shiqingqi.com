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
  /** The latest prices of each of `symbols` that the provider knows. */
  quotes: (symbols: readonly string[]) => Promise<LiveQuote[]>;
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
