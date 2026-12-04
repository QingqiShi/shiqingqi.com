import { parseEarnings, type EarningsAnswer } from "./parse-earnings.ts";
import { readDocuments } from "./read-documents.ts";
import { researchFile, symbolKey } from "./research-file.ts";
import type { SourceFailure } from "./source-failure.ts";
import type { DocumentRef, ResearchContext } from "./types.ts";

const EARNINGS_SOURCE = "yahoo_earnings";

const NOTE =
  "Both lists are the provider's own, not merged and not recomputed. In quarterly, difference and surprisePct are the provider's text, and surprisePct is a percentage (5.32 is 5.32%). In history, surprisePercent is a fraction (0.0532 is 5.32%). Dates are ISO instants.";

export interface EarningsHistoryRead {
  note: string;
  /** By symbol, from the stored answer. */
  earnings: Record<string, Omit<DocumentRef, "key"> & EarningsAnswer>;
  fetchFailures?: SourceFailure[];
}

/**
 * The provider's reported and estimated earnings per share of each symbol,
 * quarter by quarter, from one call for each symbol that `fetchDue` or
 * `refresh` allows.
 */
export async function readEarningsHistory(
  { dir, provider, now }: ResearchContext,
  { symbols, refresh }: { symbols: readonly string[]; refresh: boolean },
): Promise<EarningsHistoryRead> {
  const { documents, fetchFailures } = await readDocuments(
    { dir, now },
    {
      source: EARNINGS_SOURCE,
      keys: symbols,
      file: (symbol) =>
        researchFile(["yahoo", "earnings"], `${symbolKey(symbol)}.json`),
      policy: refresh ? "always" : "daily",
      fetch: (symbol) => provider.earnings(symbol),
      parse: parseEarnings,
      what: (symbol) => `the earnings history of ${symbol}`,
      retry: (symbol) =>
        `ask for earnings with symbols ["${symbol}"] and refresh: true`,
    },
  );
  return {
    note: NOTE,
    earnings: Object.fromEntries(
      [...documents].map(([symbol, { source, file, fetchedAt, data }]) => [
        symbol,
        { source, file, fetchedAt, ...data },
      ]),
    ),
    ...(fetchFailures.length === 0 ? {} : { fetchFailures }),
  };
}
