import { parseNews, parseSearchNews, type NewsItem } from "./parse-news.ts";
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
 * symbol on every read. Only the stories that the provider relates to the
 * symbol are given.
 */
export async function readNews(
  { dir, provider, now }: ResearchContext,
  { symbols }: { symbols: readonly string[] },
): Promise<NewsRead> {
  const { documents, fetchFailures } = await readDocuments(
    { dir, now },
    {
      source: NEWS_SOURCE,
      keys: symbols,
      file: (symbol) =>
        researchFile(["yahoo", "news"], `${symbolKey(symbol)}.json`),
      policy: "always",
      fetch: (symbol) => provider.news(symbol),
      parse: parseNews,
      what: (symbol) => `the news of ${symbol}`,
      retry: (symbol) => `ask for news with symbols ["${symbol}"] again`,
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

const SEARCH_SOURCE = "yahoo_market_news";

/** The provider's stories of the search `query`, about any company, fetched on every read. */
export async function readSearchNews(
  { dir, provider, now }: ResearchContext,
  query: string,
): Promise<
  Omit<DocumentRef, "key"> & {
    items: NewsItem[];
    fetchFailures: SourceFailure[];
  }
> {
  const { documents, fetchFailures } = await readDocuments(
    { dir, now },
    {
      source: SEARCH_SOURCE,
      keys: [query],
      file: () =>
        researchFile(
          ["yahoo", "market-news"],
          `${query.replaceAll(" ", "-")}.json`,
        ),
      policy: "always",
      fetch: () => provider.searchNews(query),
      parse: parseSearchNews,
      what: () => `the stories of the search "${query}"`,
      retry: () => "ask again",
    },
  );
  const [{ source, file, fetchedAt, data }] = documents.values();
  return { source, file, fetchedAt, items: data, fetchFailures };
}
