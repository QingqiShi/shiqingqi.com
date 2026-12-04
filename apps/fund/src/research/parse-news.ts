import { z } from "zod";
import { instantAsGiven } from "./instant-as-given.ts";

const searchSchema = z.object({
  news: z
    .array(
      z.looseObject({
        title: z.unknown(),
        publisher: z.unknown(),
        link: z.unknown(),
        providerPublishTime: z.unknown(),
        type: z.unknown(),
        relatedTickers: z.array(z.string()).optional(),
      }),
    )
    .default([]),
});

export interface NewsItem {
  title: unknown;
  publisher: unknown;
  link: unknown;
  /** An ISO instant. */
  publishedAt: unknown;
  type: unknown;
  relatedTickers: string[];
}

/** Every news item of a stored search answer, in the provider's order. */
export function parseSearchNews(body: string): NewsItem[] {
  return searchSchema.parse(JSON.parse(body)).news.map((item): NewsItem => ({
    title: item.title ?? null,
    publisher: item.publisher ?? null,
    link: item.link ?? null,
    publishedAt: instantAsGiven(item.providerPublishTime),
    type: item.type ?? null,
    relatedTickers: item.relatedTickers ?? [],
  }));
}

/**
 * The news items of a stored search answer that the provider relates to
 * `symbol`, in the provider's order. The search also gives stories about
 * other companies; those are left out.
 */
export function parseNews(body: string, symbol: string): NewsItem[] {
  return parseSearchNews(body).filter((item) =>
    item.relatedTickers.includes(symbol),
  );
}
