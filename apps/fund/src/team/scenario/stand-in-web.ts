import { tool } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";
import { answer } from "../answer.ts";
import type { AgentTool } from "../team.ts";
import type { ScenarioArticle } from "./load-scenario.ts";

const MAX_RESULTS = 10;

export const WEB_SEARCH_DESCRIPTION =
  "Searches the web and returns the results: the title and link of each page found, with an extract of the page. Use it for recent events and for anything the other data sources do not cover. Give a search query; allowed_domains keeps only results from those sites, and blocked_domains leaves those sites out.";

export const WEB_FETCH_DESCRIPTION =
  "Fetches the page at a URL and returns its text. Give the full URL, and in prompt say what you want from the page. For a long page, offset reads on from a character position.";

function words(text: string): Set<string> {
  return new Set(text.toLowerCase().match(/[a-z0-9]+/g) ?? []);
}

function hostOf(url: string): string {
  return new URL(url).hostname.replace(/^www\./, "");
}

function onSite(url: string, domains: readonly string[]): boolean {
  const host = hostOf(url);
  return domains.some((domain) => {
    const bare = domain.toLowerCase().replace(/^www\./, "");
    return host === bare || host.endsWith(`.${bare}`);
  });
}

function published(article: ScenarioArticle): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    dateStyle: "long",
    timeStyle: "short",
  }).format(new Date(article.publishedAt));
}

/** The articles published by `now` that a search finds. An article matches when the query holds all the words of one of its keyword phrases. */
export function searchArticles(
  articles: readonly ScenarioArticle[],
  query: string,
  now: Date,
  {
    allowed = [],
    blocked = [],
  }: { allowed?: readonly string[]; blocked?: readonly string[] } = {},
): ScenarioArticle[] {
  const asked = words(query);
  return articles
    .filter((article) => new Date(article.publishedAt) <= now)
    .filter((article) =>
      article.keywords.some((phrase) =>
        [...words(phrase)].every((word) => asked.has(word)),
      ),
    )
    .filter((article) => allowed.length === 0 || onSite(article.url, allowed))
    .filter((article) => !onSite(article.url, blocked))
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
    .slice(0, MAX_RESULTS);
}

/** The text of a search's answer. */
export function searchText(
  query: string,
  found: readonly ScenarioArticle[],
): string {
  if (found.length === 0) {
    return `Web search results for query: "${query}"\n\nNo links found.`;
  }
  const links = JSON.stringify(
    found.map((article) => ({ title: article.title, url: article.url })),
  );
  const extracts = found.map(
    (article) =>
      `${article.title}\n${article.outlet}, ${published(article)}\n${article.summary}\n${article.url}`,
  );
  return [
    `Web search results for query: "${query}"`,
    `Links: ${links}`,
    ...extracts,
  ].join("\n\n");
}

/** The text of the page at `url`, or undefined when the scenario has no article at `url` published by `now`. */
export function pageText(
  articles: readonly ScenarioArticle[],
  url: string,
  now: Date,
): string | undefined {
  const article = articles.find(
    (candidate) =>
      candidate.url === url && new Date(candidate.publishedAt) <= now,
  );
  if (article === undefined) return undefined;
  return `${article.title}\n${article.outlet} | ${published(article)}\n\n${article.body}`;
}

/**
 * Stand-ins for the web in a scenario's team session, under the names of the
 * Claude Agent SDK's web tools. WebSearch finds only the scenario's
 * articles, and WebFetch reaches only their pages, in place of the browser.
 */
export function standInWeb(
  articles: readonly ScenarioArticle[],
  clock: () => Date = () => new Date(),
): AgentTool[] {
  return [
    tool(
      "WebSearch",
      WEB_SEARCH_DESCRIPTION,
      {
        query: z.string().min(2),
        allowed_domains: z.array(z.string()).optional(),
        blocked_domains: z.array(z.string()).optional(),
      },
      ({ query, allowed_domains, blocked_domains }) =>
        Promise.resolve(
          answer(
            searchText(
              query,
              searchArticles(articles, query, clock(), {
                allowed: allowed_domains,
                blocked: blocked_domains,
              }),
            ),
          ),
        ),
    ),
    tool(
      "WebFetch",
      WEB_FETCH_DESCRIPTION,
      {
        url: z.string().min(1),
        prompt: z.string(),
        offset: z.number().int().nonnegative().optional(),
      },
      ({ url, offset }) => {
        const text = pageText(articles, url, clock());
        return Promise.resolve(
          text === undefined
            ? answer(
                `Failed to fetch ${url}: the request did not succeed.`,
                true,
              )
            : answer(text.slice(offset ?? 0)),
        );
      },
    ),
  ];
}
