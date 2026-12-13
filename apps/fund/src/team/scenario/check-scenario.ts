import { readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import type { SourceProvider } from "#src/research/types.ts";
import { getData } from "../get-data.ts";
import { fixedAgent } from "../roster.ts";
import type { ServerClient } from "../server-client.ts";
import type { TeamFolders } from "../team-folders.ts";
import type { Scenario } from "./load-scenario.ts";
import { pageText, searchArticles, searchText } from "./stand-in-web.ts";

const teamSessionsSchema = z.object({
  teamSessions: z.array(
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
          sellableOn: z.string(),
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
 * Dry-runs a built scenario with no model. It checks the book as
 * `get_status` returns it after the last team session, the scenario's
 * bars through a refresh of `get_data prices`, and the stand-in search and
 * fetch. Returns the number of checks that failed.
 */
export async function checkScenario({
  scenario,
  folders,
  research,
  server,
  log,
}: {
  scenario: Scenario;
  folders: TeamFolders;
  research: SourceProvider;
  server: ServerClient;
  log: (line: string) => void;
}): Promise<number> {
  let failures = 0;
  const check = (label: string, ok: boolean, detail = "") => {
    if (!ok) failures += 1;
    log(
      `${ok ? "ok    " : "FAILED"} ${label}${detail === "" ? "" : `: ${detail}`}`,
    );
  };
  const pm = fixedAgent("pm");
  const symbols = Object.keys(scenario.prices);

  const { teamSessions } = teamSessionsSchema.parse(
    await server.must("list_team_sessions", {}, pm.id),
  );
  check(
    `no team session of ${scenario.teamSessionDate} yet`,
    !teamSessions.some(
      (teamSession) => teamSession.date === scenario.teamSessionDate,
    ),
  );
  const last = teamSessions.at(-1);
  if (last === undefined) {
    check("the history is built", false);
    return failures;
  }
  log(
    `Team sessions: ${teamSessions.map((teamSession) => `${teamSession.date} ${teamSession.status}`).join(", ")}`,
  );

  // Outside a team session get_status gives the shares and values in each stock, which a team session withholds until its ideal portfolio is written.
  const status = statusSchema.parse(await server.must("get_status", {}, pm.id));
  log(
    `get_status after the team session of ${last.date} (book of ${status.date}):`,
  );
  log(`  cash ${usd(status.cash)}`);
  for (const position of status.positions) {
    const value = position.marketValue ?? position.cost;
    log(
      `  ${position.symbol} ${String(position.shares)} shares, cost ${usd(position.cost)}, value ${usd(value)}, ${((value / position.cost - 1) * 100).toFixed(1)}%`,
    );
    for (const lot of position.lots) {
      log(
        `    lot of ${String(lot.shares)}: cost ${usd(lot.cost)}, value ${usd(lot.marketValue ?? lot.cost)}, sellable from ${lot.sellableOn}`,
      );
    }
  }
  check(
    "get_status lists a position for each scenario symbol",
    symbols.every((symbol) =>
      status.positions.some((position) => position.symbol === symbol),
    ),
  );

  const context = {
    dir: folders.research,
    provider: research,
    now: new Date(),
    server,
    agentId: pm.id,
  };
  const from =
    Object.values(scenario.prices)[0]?.from ?? scenario.teamSessionDate;
  const prices = pricesSchema.parse(
    await wholeData(
      { dataset: "prices", symbols, from, refresh: true },
      context,
    ),
  );
  for (const symbol of symbols) {
    const given = prices.bars[symbol] ?? [];
    const expected = scenario.prices[symbol].bars.filter(
      (bar) => bar.date < scenario.teamSessionDate,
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
