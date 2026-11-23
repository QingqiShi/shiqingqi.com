import { z } from "zod";

/** The name a seat gives for each feed of `RELEASE_FEEDS`. */
export const releaseFeedSchema = z.enum([
  "fed",
  "fed_monetary",
  "fda",
  "eia_today",
  "eia_press",
  "prnewswire",
]);

export type ReleaseFeed = z.infer<typeof releaseFeedSchema>;

/** The RSS feeds of official and wire releases that `get_releases` reads. */
export const RELEASE_FEEDS: Record<ReleaseFeed, string> = {
  fed: "https://www.federalreserve.gov/feeds/press_all.xml",
  fed_monetary: "https://www.federalreserve.gov/feeds/press_monetary.xml",
  fda: "https://www.fda.gov/about-fda/contact-fda/stay-informed/rss-feeds/press-releases/rss.xml",
  eia_today: "https://www.eia.gov/rss/todayinenergy.xml",
  eia_press: "https://www.eia.gov/rss/press_rss.xml",
  prnewswire: "https://www.prnewswire.com/rss/news-releases-list.rss",
};
