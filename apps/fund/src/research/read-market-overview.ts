import { UNIVERSE } from "../fund/market/universe.ts";
import { parseQuotes } from "./parse-quotes.ts";
import { readDocuments, type ReadDocument } from "./read-documents.ts";
import { ResearchError } from "./research-error.ts";
import { researchFile, symbolKey } from "./research-file.ts";
import type { SourceFailure } from "./source-failure.ts";
import type { ResearchContext, UniverseStock } from "./types.ts";

const QUOTE_SOURCE = "yahoo_quote";
const UNIVERSE_KEY = "universe";
const QUOTES_FOLDER = ["yahoo", "quotes"];

const DEFAULT_OVERVIEW_FIELDS = [
  "symbol",
  "shortName",
  "regularMarketPrice",
  "regularMarketTime",
  "marketCap",
  "trailingPE",
  "forwardPE",
  "epsTrailingTwelveMonths",
  "epsForward",
  "priceToBook",
  "dividendYield",
  "fiftyTwoWeekLow",
  "fiftyTwoWeekHigh",
  "fiftyDayAverage",
  "twoHundredDayAverage",
  "averageDailyVolume3Month",
  "regularMarketVolume",
  "earningsTimestamp",
  "averageAnalystRating",
];

const NOTE =
  "Each value is the provider's own, with its own field name. The price is the provider's snapshot at regularMarketTime, not a session close: orders and valuation use the daily price bars (prices). A field the provider did not give for a stock is null. sector is the stock's sector in the universe (the S&P 500), null for a symbol outside it or a stock with no known sector. fetchedAt is the time of the oldest snapshot the answer uses.";

type Quotes = Map<string, Record<string, unknown>>;

export interface MarketOverview {
  source: string;
  fetchedAt: string;
  /** The raw files the answer uses, relative to the research folder. */
  files: string[];
  note: string;
  /** Every field name of the snapshots; ask for any of them with `fields`. */
  availableFields: string[];
  stocks: Record<string, unknown>[];
  /** By symbol: a symbol asked for that the snapshot does not hold. */
  missing?: Record<string, string>;
  fetchFailures?: SourceFailure[];
}

/**
 * The provider's quotes of the stocks of the universe, from one batched
 * call that `fetchDue` or `refresh` allows and stores as one file, or of
 * `symbols`: a symbol outside the universe has a file of its own. The
 * filters apply when it is read.
 */
export async function readMarketOverview(
  { dir, provider, now, universe: universeInForce }: ResearchContext,
  {
    refresh,
    sector,
    symbols,
    fields,
  }: {
    refresh: boolean;
    sector?: string;
    symbols?: readonly string[];
    fields?: readonly string[];
  },
): Promise<MarketOverview> {
  const universe: readonly UniverseStock[] = universeInForce
    ? await universeInForce()
    : UNIVERSE;
  const sectors = new Map(
    universe.map((stock) => [stock.symbol, stock.sector]),
  );
  const wanted = symbols
    ? [...new Set(symbols)]
    : universe.map((stock) => stock.symbol);
  const outside = wanted.filter((symbol) => !sectors.has(symbol));
  const keys = [
    ...(wanted.some((symbol) => sectors.has(symbol)) ? [UNIVERSE_KEY] : []),
    ...outside,
  ];
  const { documents, fetchFailures } = await readDocuments(
    { dir, now },
    {
      source: QUOTE_SOURCE,
      keys,
      file: (key) =>
        researchFile(
          QUOTES_FOLDER,
          `${key === UNIVERSE_KEY ? UNIVERSE_KEY : symbolKey(key)}.json`,
        ),
      refresh,
      fetch: (key) =>
        provider.quotes(
          key === UNIVERSE_KEY ? universe.map((stock) => stock.symbol) : [key],
        ),
      parse: parseQuotes,
      what: (key) =>
        key === UNIVERSE_KEY
          ? "the quotes of the universe"
          : `the quote of ${key}`,
      retry: () => "ask for quotes with refresh: true",
    },
  );
  const read = [...documents.values()];
  const documentOf = (symbol: string): ReadDocument<Quotes> | undefined =>
    documents.get(sectors.has(symbol) ? UNIVERSE_KEY : symbol);
  const availableFields = [
    ...new Set(
      read.flatMap((document) =>
        [...document.data.values()].flatMap((quote) => Object.keys(quote)),
      ),
    ),
  ].sort();
  // Every row of the answer has the sector, so a request for it is not an error.
  const wantedFields =
    fields?.filter((field) => field !== "sector") ?? DEFAULT_OVERVIEW_FIELDS;
  const available = new Set(availableFields);
  const unknownFields = wantedFields.filter((field) => !available.has(field));
  if (fields && unknownFields.length > 0) {
    throw new ResearchError(
      "unknown_field",
      `The provider gives no field ${unknownFields.join(", ")} for any stock in this snapshot. Ask only for names in availableFields, spelled as they are there.`,
      { availableFields },
    );
  }
  const wantedSector = sector?.trim().toLowerCase();
  const shown = wanted.filter(
    (symbol) =>
      wantedSector === undefined ||
      sectors.get(symbol)?.toLowerCase() === wantedSector,
  );
  const missing = shown
    .filter((symbol) => !documentOf(symbol)?.data.has(symbol))
    .map((symbol): [string, string] => [
      symbol,
      `The snapshot of ${documentOf(symbol)?.fetchedAt ?? "now"} has no quote of ${symbol}: the provider did not give one, or the symbol was added after the fetch. Check the symbol (use the Yahoo form, such as BRK-B), or ask for quotes with refresh: true to fetch it again.`,
    ]);
  return {
    source: QUOTE_SOURCE,
    fetchedAt: read
      .map((document) => document.fetchedAt)
      .reduce((oldest, time) => (time < oldest ? time : oldest)),
    files: read.map((document) => document.file),
    note: NOTE,
    availableFields,
    stocks: shown.flatMap((symbol) => {
      const quote = documentOf(symbol)?.data.get(symbol);
      if (!quote) return [];
      return [
        {
          symbol,
          sector: sectors.get(symbol) ?? null,
          ...Object.fromEntries(
            wantedFields.map((field) => [field, quote[field] ?? null]),
          ),
        },
      ];
    }),
    ...(missing.length === 0 ? {} : { missing: Object.fromEntries(missing) }),
    ...(fetchFailures.length === 0 ? {} : { fetchFailures }),
  };
}
