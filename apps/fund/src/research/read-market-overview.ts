import { parseQuotes } from "./parse-quotes.ts";
import { readDocuments, type ReadDocument } from "./read-documents.ts";
import { readIndexMembers } from "./read-index-members.ts";
import { readIndexSectors } from "./read-index-sectors.ts";
import { ResearchError } from "./research-error.ts";
import { researchFile, symbolKey } from "./research-file.ts";
import { SECTOR_FUNDS } from "./sector-funds.ts";
import type { SourceFailure } from "./source-failure.ts";
import type { ResearchContext } from "./types.ts";

const QUOTE_SOURCE = "yahoo_quote";
const INDEX_KEY = "sp500";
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
  "Each value is the provider's own, with its own field name. The price is the provider's snapshot at regularMarketTime, not a session close: orders and valuation use the daily price bars (prices). A field the provider did not give for a stock is null. sector is the stock's GICS sector: that of the Select Sector SPDR fund that holds it, null for a stock that none of them holds. fetchedAt is the time of the oldest snapshot the answer uses.";

type Quotes = Map<string, Record<string, unknown>>;

/** The part of a quotes answer about `symbol`, in the answer's own shape. */
function quotesAlone(body: string, symbol: string): string {
  const quote = parseQuotes(body).get(symbol);
  return JSON.stringify(quote ? [quote] : []);
}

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

export interface QuotesRead {
  /** The symbols asked for, or the S&P 500 companies. */
  wanted: readonly string[];
  sectorOf: (symbol: string) => string | null;
  quoteOf: (symbol: string) => Record<string, unknown> | undefined;
  /** Every field name of the snapshots. */
  availableFields: string[];
  /** The time of the oldest snapshot the read uses. */
  fetchedAt: string;
  files: string[];
  fetchFailures: SourceFailure[];
}

/**
 * The provider's quotes of the S&P 500 companies, stored as one file, or of
 * `symbols`, each in a file of its own, from one call to the provider on
 * every read; with each stock's sector.
 */
export async function readQuotes(
  context: ResearchContext,
  symbols?: readonly string[],
): Promise<QuotesRead> {
  const { dir, provider, now } = context;
  const index = symbols ? null : await readIndexMembers(context);
  const indexSectors = await readIndexSectors(context);
  const members = index?.holdings.members.map((member) => member.symbol) ?? [];
  const wanted = symbols ? [...new Set(symbols)] : members;
  const keys = index ? [INDEX_KEY] : wanted;
  let batch: Promise<string> | undefined;
  const quotesOf = (batched: readonly string[]) =>
    (batch ??= provider.quotes(batched));
  const { documents, fetchFailures } = await readDocuments(
    { dir, now },
    {
      source: QUOTE_SOURCE,
      keys,
      file: (key) =>
        researchFile(
          QUOTES_FOLDER,
          `${key === INDEX_KEY ? INDEX_KEY : symbolKey(key)}.json`,
        ),
      policy: "always",
      fetch: async (key) =>
        key === INDEX_KEY
          ? quotesOf(members)
          : quotesAlone(await quotesOf(wanted), key),
      parse: parseQuotes,
      what: (key) =>
        key === INDEX_KEY
          ? "the quotes of the S&P 500 companies"
          : `the quote of ${key}`,
      retry: () => "ask for quotes again",
    },
  );
  const read = [...documents.values()];
  const documentOf = (symbol: string): ReadDocument<Quotes> | undefined =>
    documents.get(index ? INDEX_KEY : symbol);
  return {
    wanted,
    sectorOf: (symbol) => indexSectors.sectors.get(symbol) ?? null,
    quoteOf: (symbol) => documentOf(symbol)?.data.get(symbol),
    availableFields: [
      ...new Set(
        read.flatMap((document) =>
          [...document.data.values()].flatMap((quote) => Object.keys(quote)),
        ),
      ),
    ].sort(),
    fetchedAt: read
      .map((document) => document.fetchedAt)
      .reduce((oldest, time) => (time < oldest ? time : oldest)),
    files: [
      ...(index ? [index.file] : []),
      ...indexSectors.files,
      ...read.map((document) => document.file),
    ],
    fetchFailures: [
      ...(index?.fetchFailure ? [index.fetchFailure] : []),
      ...indexSectors.fetchFailures,
      ...fetchFailures,
    ],
  };
}

/**
 * The quotes of `readQuotes`, only those of `sector` when it is given, with
 * the fields asked for.
 */
export async function readMarketOverview(
  context: ResearchContext,
  {
    sector,
    symbols,
    fields,
  }: {
    sector?: string;
    symbols?: readonly string[];
    fields?: readonly string[];
  },
): Promise<MarketOverview> {
  const wantedSector = sector?.trim().toLowerCase();
  if (
    wantedSector !== undefined &&
    !SECTOR_FUNDS.some((fund) => fund.sector.toLowerCase() === wantedSector)
  ) {
    throw new ResearchError(
      "unknown_sector",
      `There is no sector ${sector ?? ""}. The sectors are: ${SECTOR_FUNDS.map((fund) => fund.sector).join(", ")}.`,
    );
  }
  const quotes = await readQuotes(context, symbols);
  const { sectorOf, quoteOf, availableFields } = quotes;
  const shown = quotes.wanted.filter(
    (symbol) =>
      wantedSector === undefined ||
      sectorOf(symbol)?.toLowerCase() === wantedSector,
  );
  // Every row has the sector, so a request for it is not an error.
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
  const missing = shown
    .filter((symbol) => !quoteOf(symbol))
    .map((symbol): [string, string] => [
      symbol,
      `The snapshot has no quote of ${symbol}: the provider did not give one. Check the symbol (use the Yahoo form, such as BRK-B), or ask for quotes again.`,
    ]);
  return {
    source: QUOTE_SOURCE,
    fetchedAt: quotes.fetchedAt,
    files: quotes.files,
    note: NOTE,
    availableFields,
    stocks: shown.flatMap((symbol) => {
      const quote = quoteOf(symbol);
      if (!quote) return [];
      return [
        {
          symbol,
          sector: sectorOf(symbol),
          ...Object.fromEntries(
            wantedFields.map((field) => [field, quote[field] ?? null]),
          ),
        },
      ];
    }),
    ...(missing.length === 0 ? {} : { missing: Object.fromEntries(missing) }),
    ...(quotes.fetchFailures.length === 0
      ? {}
      : { fetchFailures: quotes.fetchFailures }),
  };
}
