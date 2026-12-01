import { asRecord } from "./as-record.ts";
import { htmlText } from "./html-text.ts";
import { parseXml } from "./parse-xml.ts";
import { xmlText } from "./xml-text.ts";

export interface FeedItem {
  title: string | null;
  /** Absolute: a link relative to the feed is resolved against `feedUrl`. */
  link: string | null;
  /** An ISO instant when the feed's date parses, else the date as the feed gives it. */
  publishedAt: string | null;
  /** The description as text: HTML tags removed, not shortened. */
  summary: string | null;
}

function absolute(link: string, feedUrl: string): string {
  try {
    return new URL(link, feedUrl).toString();
  } catch {
    return link;
  }
}

function instant(text: string): string {
  const time = Date.parse(text);
  return Number.isNaN(time) ? text : new Date(time).toISOString();
}

/** The items of an RSS 2.0 feed, in the feed's order. Throws when the text is not an RSS feed. */
export function parseRss(body: string, feedUrl: string): FeedItem[] {
  const channel = asRecord(asRecord(parseXml(body).rss)?.channel);
  if (!channel) throw new Error("The answer is not an RSS feed.");
  const items = Array.isArray(channel.item) ? channel.item : [];
  return items.map((value: unknown): FeedItem => {
    const item = asRecord(value) ?? {};
    const title = xmlText(item.title);
    const link = xmlText(item.link);
    const published = xmlText(item.pubDate);
    const description = xmlText(item.description);
    return {
      title: title === null ? null : htmlText(title),
      link: link === null || link === "" ? null : absolute(link, feedUrl),
      publishedAt: published === null ? null : instant(published),
      summary: description === null ? null : htmlText(description),
    };
  });
}
