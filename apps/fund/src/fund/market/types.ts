/**
 * Where the market data comes from. Every value is what the provider says.
 * Each value is plain JSON, so a test can replay a recorded answer.
 */
export interface MarketProvider {
  /** The name stored as the `source` of each row, such as `yahoo`. */
  source: string;
  /** Daily bars, dividends and splits from the start of `from` (a `YYYY-MM-DD`) to `to`. */
  priceHistory: (
    symbol: string,
    range: { from: string; to: Date },
  ) => Promise<PriceHistory>;
  /** What the provider calls `symbol`; null when it knows no such symbol. */
  profile: (symbol: string) => Promise<InstrumentProfile | null>;
  /** The latest prices of each of `symbols` that the provider knows. */
  quotes: (symbols: readonly string[]) => Promise<LiveQuote[]>;
}

/** A price and the ISO instant of the trade it is of. */
export interface QuotePrice {
  price: number;
  time: string;
}

/** What the exchange is doing as the provider says: in the pre-market, the regular session or the post-market, or closed (overnight, a weekend or a holiday). */
export type MarketState = "pre" | "regular" | "post" | "closed";

/** The latest prices of a symbol: of its last pre-market, regular and post-market trade, each null when the provider has none. An index trades only in the regular session. */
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
  /** The provider's sector, named as the GICS sector it matches. */
  sector: string | null;
  /** The provider's industry, which is not a GICS sub-industry. */
  industry: string | null;
}

export interface PriceHistory {
  /** As the exchange quotes it, such as `USD`. */
  quoteCurrency: string;
  /** The IANA time zone of the exchange, such as `America/New_York`. */
  timeZone: string;
  /** The regular session of the exchange that is in progress, next or last. */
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
