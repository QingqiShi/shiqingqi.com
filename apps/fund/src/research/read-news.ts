import { parseNews, type NewsItem } from "./parse-news.ts";
import { readDocuments } from "./read-documents.ts";
import { researchFile, symbolKey } from "./research-file.ts";
import type { SourceFailure } from "./source-failure.ts";
import type { DocumentRef, ResearchContext } from "./types.ts";

const NEWS_SOURCE = "yahoo_news";

export interface NewsRead {
  /** By symbol: the headlines of the stored search, newest first as the provider gives them. */
  news: Record<string, Omit<DocumentRef, "key"> & { items: NewsItem[] }>;
  fetchFailures?: SourceFailure[];
}

/**
 * The provider's headlines about each symbol, from one search for each
 * symbol that `fetchDue` or `refresh` allows. Only the stories that the
 * provider relates to the symbol are given.
 */
export async function readNews(
  { dir, provider, now }: ResearchContext,
  { symbols, refresh }: { symbols: readonly string[]; refresh: boolean },
): Promise<NewsRead> {
  const { documents, fetchFailures } = await readDocuments(
    { dir, now },
    {
      source: NEWS_SOURCE,
      keys: symbols,
      file: (symbol) =>
        researchFile(["yahoo", "news"], `${symbolKey(symbol)}.json`),
      refresh,
      fetch: (symbol) => provider.news(symbol),
      parse: parseNews,
      what: (symbol) => `the news of ${symbol}`,
      retry: (symbol) =>
        `ask for news with symbols ["${symbol}"] and refresh: true`,
    },
  );
  return {
    news: Object.fromEntries(
      [...documents].map(([symbol, { source, file, fetchedAt, data }]) => [
        symbol,
        { source, file, fetchedAt, items: data },
      ]),
    ),
    ...(fetchFailures.length === 0 ? {} : { fetchFailures }),
  };
}
