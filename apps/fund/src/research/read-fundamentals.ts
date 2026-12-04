import { newYorkDay } from "./fetch-due.ts";
import { parseFundamentals, type Fundamentals } from "./parse-fundamentals.ts";
import { readDocuments } from "./read-documents.ts";
import { researchFile, symbolKey } from "./research-file.ts";
import type { SourceFailure } from "./source-failure.ts";
import type { ResearchContext } from "./types.ts";

const FUNDAMENTALS_SOURCE = "yahoo_fundamentals";

export interface SymbolFundamentals {
  symbol: string;
  /** The day in New York of `fetchedAt`. */
  fetchedOn: string;
  source: string;
  file: string;
  fetchedAt: string;
  data: Fundamentals;
}

export interface FundamentalsRead {
  /** By symbol: the stored statements. */
  fundamentals: Record<string, SymbolFundamentals>;
  /** Only when a fetch failed: the statements of these symbols may be stale. */
  fetchFailures?: SourceFailure[];
}

/**
 * The provider's earnings statements and key figures of each symbol, from
 * one file for each symbol, fetched when `fetchDue` or `refresh` allows.
 */
export async function readFundamentals(
  { dir, provider, now }: ResearchContext,
  { symbols, refresh }: { symbols: readonly string[]; refresh: boolean },
): Promise<FundamentalsRead> {
  const { documents, fetchFailures } = await readDocuments(
    { dir, now },
    {
      source: FUNDAMENTALS_SOURCE,
      keys: symbols,
      file: (symbol) =>
        researchFile(["yahoo", "fundamentals"], `${symbolKey(symbol)}.json`),
      policy: refresh ? "always" : "daily",
      fetch: (symbol) => provider.fundamentals(symbol, now),
      parse: parseFundamentals,
      what: (symbol) => `the earnings statements of ${symbol}`,
      retry: (symbol) =>
        `ask for financials with symbols ["${symbol}"] and refresh: true`,
    },
  );
  return {
    fundamentals: Object.fromEntries(
      [...documents].map(([symbol, { source, file, fetchedAt, data }]) => [
        symbol,
        {
          symbol,
          fetchedOn: newYorkDay(new Date(fetchedAt)),
          source,
          file,
          fetchedAt,
          data,
        },
      ]),
    ),
    ...(fetchFailures.length === 0 ? {} : { fetchFailures }),
  };
}
