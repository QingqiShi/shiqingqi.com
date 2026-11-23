/**
 * Where the research sources come from. Each method gives the raw text of
 * one answer, exactly as the source sent it, so that the research folder
 * keeps it unchanged and a test can replay a recorded answer.
 */
export interface SourceProvider {
  /** The JSON of the provider's quotes of every symbol, from one call. */
  quotes: (symbols: readonly string[]) => Promise<string>;
  /** The JSON of the provider's search for news about `symbol`. */
  news: (symbol: string) => Promise<string>;
  /** The JSON of the provider's earnings history and estimates of `symbol`. */
  earnings: (symbol: string) => Promise<string>;
  /**
   * The JSON of the provider's earnings statements of `symbol` as of `now`:
   * `{ summary, quarterly, annual, trailing }`, one member for each call.
   */
  fundamentals: (symbol: string, now: Date) => Promise<string>;
  /** The text a server answers to a GET of `url`. It throws on an HTTP error. */
  get: (url: string) => Promise<string>;
  /** The text a server answers to a POST of `body` as JSON. It throws on an HTTP error. */
  postJson: (url: string, body: unknown) => Promise<string>;
  /**
   * The text the SEC's EDGAR answers to a GET of `url` on `www.sec.gov` or
   * `data.sec.gov`. It throws on an HTTP error. Null when there is no
   * identity to send to the SEC, which then must not be called.
   */
  sec: ((url: string) => Promise<string>) | null;
  /**
   * Downloads the SEC's file at `url`, such as a zip of about 100 MB, to the
   * absolute path `file`, and throws when the download is not complete.
   * Null when `sec` is null.
   */
  secDownload: ((url: string, file: string) => Promise<void>) | null;
}

/** A stock of the investment universe, with its sector. */
export interface UniverseStock {
  symbol: string;
  sector: string | null;
}

/** What a research tool runs with. */
export interface ResearchContext {
  /** The absolute path of the research folder. */
  dir: string;
  provider: SourceProvider;
  now: Date;
  /**
   * The universe in force, as the platform's `get_universe` gives it.
   * Without it, the tools use the starting list of `universe.json`, which
   * can be out of date.
   */
  universe?: () => Promise<readonly UniverseStock[]>;
}

/** Which raw file an answer used. */
export interface DocumentRef {
  source: string;
  key: string;
  /** The path of the raw file, relative to the research folder. */
  file: string;
  /** An ISO instant: the file's modification time. */
  fetchedAt: string;
}
