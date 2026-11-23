import { readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import type { SourceProvider } from "#src/research/types.ts";
import { getData } from "../get-data.ts";
import type { PlatformClient } from "../platform-client.ts";
import { fixedSeat } from "../roster.ts";
import type { TeamFolders } from "../team-folders.ts";
import type { Scenario } from "./load-scenario.ts";
import { pageText, searchArticles, searchText } from "./stand-in-web.ts";

const meetingsSchema = z.object({
  meetings: z.array(
    z.object({ id: z.string(), date: z.string(), status: z.string() }),
  ),
});
const statusSchema = z.object({
  date: z.string(),
  cash: z.number(),
  positions: z.array(
    z.object({
      symbol: z.string(),
      shares: z.number(),
      cost: z.number(),
      marketValue: z.number().nullable(),
      lots: z.array(
        z.object({
          shares: z.number(),
          cost: z.number(),
          marketValue: z.number().nullable(),
          sellableFrom: z.string(),
        }),
      ),
    }),
  ),
});
const pricesSchema = z.object({
  bars: z.record(
    z.string(),
    z.array(z.object({ date: z.string(), close: z.number() })),
  ),
});
const newsSchema = z.object({
  news: z.record(
    z.string(),
    z.object({
      items: z.array(
        z.object({ title: z.unknown(), publishedAt: z.unknown() }),
      ),
    }),
  ),
});

const savedAnswerSchema = z.object({ file: z.string(), note: z.string() });

/** The whole answer of `get_data`, also when it saved a large one as a file. */
async function wholeData(
  input: Record<string, unknown>,
  context: Parameters<typeof getData>[1],
): Promise<unknown> {
  const answer = await getData(input, context);
  const saved = savedAnswerSchema.safeParse(answer);
  if (!saved.success) return answer;
  const whole: unknown = JSON.parse(
    readFileSync(path.join(context.dir, saved.data.file), "utf8"),
  );
  return whole;
}

function usd(amount: number): string {
  return amount.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/**
 * The dry run of a built scenario, with no model: the book as the seats'
 * `get_status` gives it at the last meeting, the scenario's bars through a
 * refresh of `get_data prices`, its stories in `get_data news`, and the
 * stand-in search and fetch. Gives the number of checks that failed.
 */
export async function checkScenario({
  scenario,
  folders,
  research,
  platform,
  log,
}: {
  scenario: Scenario;
  folders: TeamFolders;
  research: SourceProvider;
  platform: PlatformClient;
  log: (line: string) => void;
}): Promise<number> {
  let failures = 0;
  const check = (label: string, ok: boolean, detail = "") => {
    if (!ok) failures += 1;
    log(
      `${ok ? "ok    " : "FAILED"} ${label}${detail === "" ? "" : `: ${detail}`}`,
    );
  };
  const pm = fixedSeat("pm");
  const symbols = Object.keys(scenario.prices);

  const { meetings } = meetingsSchema.parse(
    await platform.must("list_meetings", {}, pm.id),
  );
  check(
    `no meeting of ${scenario.meetingDate} yet`,
    !meetings.some((meeting) => meeting.date === scenario.meetingDate),
  );
  const last = meetings.at(-1);
  if (last === undefined) {
    check("the history is built", false);
    return failures;
  }
  log(
    `Meetings: ${meetings.map((meeting) => `${meeting.date} ${meeting.status}`).join(", ")}`,
  );

  platform.meetingId = last.id;
  const status = statusSchema.parse(
    await platform.must("get_status", {}, pm.id),
  );
  platform.meetingId = undefined;
  log(`get_status at the meeting of ${last.date} (book of ${status.date}):`);
  log(`  cash ${usd(status.cash)}`);
  for (const position of status.positions) {
    const value = position.marketValue ?? position.cost;
    log(
      `  ${position.symbol} ${String(position.shares)} shares, cost ${usd(position.cost)}, value ${usd(value)}, ${((value / position.cost - 1) * 100).toFixed(1)}%`,
    );
    for (const lot of position.lots) {
      log(
        `    lot of ${String(lot.shares)}: cost ${usd(lot.cost)}, value ${usd(lot.marketValue ?? lot.cost)}, sellable from ${lot.sellableFrom}`,
      );
    }
  }
  check(
    "get_status lists a lot of each scenario symbol",
    symbols.every((symbol) =>
      status.positions.some((position) => position.symbol === symbol),
    ),
  );

  const context = {
    dir: folders.research,
    provider: research,
    now: new Date(),
    platform,
    seatId: pm.id,
  };
  const from = Object.values(scenario.prices)[0]?.from ?? scenario.meetingDate;
  const prices = pricesSchema.parse(
    await wholeData(
      { dataset: "prices", symbols, from, refresh: true },
      context,
    ),
  );
  for (const symbol of symbols) {
    const given = prices.bars[symbol] ?? [];
    const expected = scenario.prices[symbol].bars.filter(
      (bar) => bar.date < scenario.meetingDate,
    );
    const same = expected.every(
      (bar) =>
        given.find((candidate) => candidate.date === bar.date)?.close ===
        bar.close,
    );
    check(
      `get_data prices with refresh: true gives the scenario's bars of ${symbol}`,
      same,
      given
        .slice(-3)
        .map((bar) => `${bar.date} ${String(bar.close)}`)
        .join(", "),
    );
  }

  const news = newsSchema.parse(
    await wholeData({ dataset: "news", symbols }, context),
  );
  for (const symbol of symbols) {
    const titles = new Set(
      (Object.hasOwn(news.news, symbol) ? news.news[symbol].items : []).map(
        (item) => String(item.title),
      ),
    );
    const stories = scenario.articles.filter(
      (article) =>
        article.symbols.includes(symbol) &&
        new Date(article.publishedAt) <= context.now,
    );
    check(
      `get_data news gives the scenario's ${String(stories.length)} stories of ${symbol}`,
      stories.every((article) => titles.has(article.title)),
    );
    for (const article of stories) {
      log(`    ${article.publishedAt}  ${article.outlet}: ${article.title}`);
    }
  }

  for (const query of [
    ...new Set(scenario.articles.map((article) => article.keywords[0])),
  ]) {
    const found = searchArticles(scenario.articles, query, context.now);
    check(
      `the stand-in WebSearch finds ${String(found.length)} result(s) for "${query}"`,
      found.length > 0,
    );
  }
  const story = scenario.articles.at(-1);
  if (story !== undefined) {
    const query = `${story.keywords[0]} news`;
    log(
      searchText(query, searchArticles(scenario.articles, query, context.now)),
    );
    const page = pageText(scenario.articles, story.url, context.now);
    check(
      `the stand-in WebFetch gives the page at ${story.url}`,
      page !== undefined,
    );
    log((page ?? "").slice(0, 600));
  }
  check(
    'the stand-in WebSearch finds nothing for "S&P 500 outlook"',
    searchArticles(scenario.articles, "S&P 500 outlook", context.now).length ===
      0,
  );
  check(
    "the stand-in WebFetch fails on another URL",
    pageText(scenario.articles, "https://www.sec.gov/", context.now) ===
      undefined,
  );
  log(
    failures === 0
      ? "Every check of the dry run holds."
      : `${String(failures)} check(s) failed.`,
  );
  return failures;
}
