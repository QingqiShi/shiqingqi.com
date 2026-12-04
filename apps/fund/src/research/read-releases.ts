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

/** The items of one feed of releases, fetched on every read. */
export async function readReleases(
  { dir, provider, now }: ResearchContext,
  { source }: { source: ReleaseFeed },
): Promise<ReleasesRead> {
  const url = RELEASE_FEEDS[source];
  const { document, fetchFailures } = await readDocument(
    { dir, now },
    {
      source,
      key: source,
      file: researchFile(["releases"], `${source}.xml`),
      policy: "always",
      fetch: () => provider.get(url),
      parse: parseRss,
      what: `the ${source} feed`,
      retry: `ask for releases with source "${source}" again`,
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
