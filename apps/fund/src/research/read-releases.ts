import { parseRss, type FeedItem } from "./parse-rss.ts";
import { readDocument } from "./read-document.ts";
import { RELEASE_FEEDS, type ReleaseFeed } from "./release-feeds.ts";
import { researchFile } from "./research-file.ts";
import type { SourceFailure } from "./source-failure.ts";
import type { ResearchContext } from "./types.ts";

export interface ReleasesRead {
  source: ReleaseFeed;
  url: string;
  file: string;
  fetchedAt: string;
  /** In the feed's order, which is newest first for each of these feeds. */
  items: FeedItem[];
  fetchFailures?: SourceFailure[];
}

/** The items of one feed of releases, fetched when `fetchDue` or `refresh` allows. */
export async function readReleases(
  { dir, provider, now }: ResearchContext,
  { source, refresh }: { source: ReleaseFeed; refresh: boolean },
): Promise<ReleasesRead> {
  const url = RELEASE_FEEDS[source];
  const { document, fetchFailures } = await readDocument(
    { dir, now },
    {
      source,
      key: source,
      file: researchFile(["releases"], `${source}.xml`),
      refresh,
      fetch: () => provider.get(url),
      parse: parseRss,
      what: `the ${source} feed`,
      retry: `ask for releases with source "${source}" and refresh: true`,
    },
  );
  return {
    source,
    url,
    file: document.file,
    fetchedAt: document.fetchedAt,
    items: document.data,
    ...(fetchFailures.length === 0 ? {} : { fetchFailures }),
  };
}
