import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { spdrHoldingsUrl } from "#src/research/read-spdr-holdings.ts";
import { SECTOR_FUNDS } from "#src/research/sector-funds.ts";
import type { SourceProvider } from "#src/research/types.ts";
import type { ScenarioBar } from "#src/scenario/scenario-marker.ts";
import type { Scenario } from "./load-scenario.ts";

type Fields = Record<string, unknown>;

/** The scenario's last bar by `now`, the close before it, and the bars so far. */
interface ScenarioDay {
  last: ScenarioBar;
  previousClose: number;
  bars: ScenarioBar[];
}

function isFields(value: unknown): value is Fields {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function numberOf(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value)
    ? value
    : undefined;
}

function scenarioDay(
  scenario: Scenario,
  symbol: string,
  now: Date,
): ScenarioDay | undefined {
  if (!Object.hasOwn(scenario.prices, symbol)) return undefined;
  const prices = scenario.prices[symbol];
  const bars = prices.bars.filter((bar) => new Date(bar.time) <= now);
  const last = bars.at(-1);
  if (last === undefined) return undefined;
  return {
    last,
    previousClose: bars.at(-2)?.close ?? prices.anchorClose,
    bars,
  };
}

const SET_FROM_LAST: Record<string, (day: ScenarioDay) => number> = {
  regularMarketPrice: (day) => day.last.close,
  currentPrice: (day) => day.last.close,
  regularMarketOpen: (day) => day.last.open,
  open: (day) => day.last.open,
  regularMarketDayHigh: (day) => day.last.high,
  dayHigh: (day) => day.last.high,
  regularMarketDayLow: (day) => day.last.low,
  dayLow: (day) => day.last.low,
  regularMarketVolume: (day) => day.last.volume,
  volume: (day) => day.last.volume,
  regularMarketPreviousClose: (day) => day.previousClose,
  previousClose: (day) => day.previousClose,
  regularMarketChange: (day) => day.last.close - day.previousClose,
};

/** Fields that move with the price. */
const SCALED = [
  "marketCap",
  "trailingPE",
  "forwardPE",
  "priceToBook",
  "priceEpsCurrentYear",
  "priceToSalesTrailing12Months",
];
/** Fields that move against the price. */
const INVERSE = ["dividendYield", "trailingAnnualDividendYield"];
/** Fields of trading outside the session, which the scenario does not have. */
const DROPPED = /^(postMarket|preMarket|fullday)|^(bid|ask|bidSize|askSize)$/;

function round(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

/**
 * One object of the source's answer (a quote, or a module of the
 * statements' summary) with the scenario's price in it: the fields of the
 * day from the last bar, the ratios scaled by the change of price, and
 * the 52-week and moving-average figures measured from the new price.
 */
function patch(
  fields: Fields,
  day: ScenarioDay,
  realPrice: number | undefined,
): Fields {
  const price = day.last.close;
  const ratio = realPrice === undefined ? 1 : price / realPrice;
  const out: Fields = {};
  for (const [key, value] of Object.entries(fields)) {
    if (DROPPED.test(key)) continue;
    out[key] = value;
  }
  for (const [key, from] of Object.entries(SET_FROM_LAST)) {
    if (key in out) out[key] = round(from(day), 4);
  }
  if (typeof fields.regularMarketChangePercent === "number") {
    const change = price / day.previousClose - 1;
    const realChange =
      typeof fields.regularMarketChange === "number" &&
      typeof fields.regularMarketPreviousClose === "number" &&
      fields.regularMarketPreviousClose !== 0
        ? fields.regularMarketChange / fields.regularMarketPreviousClose
        : fields.regularMarketChangePercent;
    const inPercent =
      Math.abs(fields.regularMarketChangePercent - realChange * 100) <
      Math.abs(fields.regularMarketChangePercent - realChange);
    out.regularMarketChangePercent = round(
      inPercent ? change * 100 : change,
      6,
    );
  }
  if ("regularMarketDayRange" in out) {
    out.regularMarketDayRange = { low: day.last.low, high: day.last.high };
  }
  if ("regularMarketTime" in out) {
    out.regularMarketTime = new Date(
      new Date(day.last.time).getTime() + 6.5 * 3_600_000,
    ).toISOString();
  }
  for (const key of SCALED) {
    if (typeof out[key] === "number") out[key] = round(out[key] * ratio, 6);
  }
  for (const key of INVERSE) {
    if (typeof out[key] === "number") out[key] = round(out[key] / ratio, 6);
  }
  const lows = day.bars.map((bar) => bar.low);
  const highs = day.bars.map((bar) => bar.high);
  if (typeof out.fiftyTwoWeekLow === "number") {
    out.fiftyTwoWeekLow = Math.min(out.fiftyTwoWeekLow, ...lows);
  }
  if (typeof out.fiftyTwoWeekHigh === "number") {
    out.fiftyTwoWeekHigh = Math.max(out.fiftyTwoWeekHigh, ...highs);
  }
  const low = out.fiftyTwoWeekLow;
  const high = out.fiftyTwoWeekHigh;
  if (typeof low === "number" && typeof high === "number") {
    if ("fiftyTwoWeekRange" in out) out.fiftyTwoWeekRange = { low, high };
    if ("fiftyTwoWeekLowChange" in out) {
      out.fiftyTwoWeekLowChange = round(price - low, 4);
      out.fiftyTwoWeekLowChangePercent = round((price - low) / low, 6);
    }
    if ("fiftyTwoWeekHighChange" in out) {
      out.fiftyTwoWeekHighChange = round(price - high, 4);
      out.fiftyTwoWeekHighChangePercent = round((price - high) / high, 6);
    }
  }
  if (typeof out.fiftyTwoWeekChangePercent === "number") {
    out.fiftyTwoWeekChangePercent = round(
      ((1 + out.fiftyTwoWeekChangePercent / 100) * ratio - 1) * 100,
      6,
    );
  }
  if (typeof out["52WeekChange"] === "number") {
    out["52WeekChange"] = round((1 + out["52WeekChange"]) * ratio - 1, 6);
  }
  for (const days of ["fiftyDay", "twoHundredDay"]) {
    const average = out[`${days}Average`];
    if (typeof average === "number" && `${days}AverageChange` in out) {
      out[`${days}AverageChange`] = round(price - average, 4);
      out[`${days}AverageChangePercent`] = round(
        (price - average) / average,
        6,
      );
    }
  }
  const recent = day.bars.slice(-10);
  if (typeof out.averageDailyVolume10Day === "number" && recent.length === 10) {
    out.averageDailyVolume10Day = Math.round(
      recent.reduce((sum, bar) => sum + bar.volume, 0) / recent.length,
    );
  }
  return out;
}

/** The source's search answer with the scenario's stories about `symbol` in place of the source's stories from the scenario's first date on. */
function newsAnswer(
  body: string,
  scenario: Scenario,
  symbol: string,
  now: Date,
): string {
  const answer: unknown = JSON.parse(body);
  if (!isFields(answer)) return body;
  const from = Object.hasOwn(scenario.prices, symbol)
    ? scenario.prices[symbol].from
    : undefined;
  const given: unknown[] = Array.isArray(answer.news) ? answer.news : [];
  const kept = given.filter(
    (item: unknown) =>
      isFields(item) &&
      typeof item.providerPublishTime === "string" &&
      (from === undefined || item.providerPublishTime < from),
  );
  const stories = storiesBy(scenario, now).filter((story) =>
    story.relatedTickers.includes(symbol),
  );
  return JSON.stringify({ ...answer, news: [...stories, ...kept] });
}

/** The scenario's stories published by `now`, newest first, in the shape of the source's search answer. */
function storiesBy(scenario: Scenario, now: Date) {
  return scenario.articles
    .filter((article) => new Date(article.publishedAt) <= now)
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
    .map((article) => ({
      uuid: randomUUID(),
      title: article.title,
      publisher: article.outlet,
      link: article.url,
      providerPublishTime: article.publishedAt,
      type: "STORY",
      relatedTickers: article.symbols,
    }));
}

const holdingsFunds = ["spy", ...SECTOR_FUNDS.map(({ fund }) => fund)];

/**
 * The research source with a scenario in it: the quotes and the
 * statements' prices of the scenario's symbols follow its last bar by
 * now, and their news is the scenario's stories with the source's stories
 * from before the scenario's first date. A search for news about any
 * company gives only the scenario's stories. The S&P 500 list and the sectors
 * are the scenario's own holdings files, never today's. Everything else is
 * the source's answer as it is.
 */
export function scenarioSourceProvider(
  real: SourceProvider,
  scenario: Scenario,
  clock: () => Date = () => new Date(),
): SourceProvider {
  const overridden = (symbol: string) => Object.hasOwn(scenario.prices, symbol);
  return {
    ...real,
    async getBytes(url) {
      const fund = holdingsFunds.find((name) => spdrHoldingsUrl(name) === url);
      if (fund === undefined) return real.getBytes(url);
      if (!Object.hasOwn(scenario.spdrHoldingsFiles, fund)) {
        throw new Error(`This made-up past has no holdings of ${fund}`);
      }
      return new Uint8Array(await readFile(scenario.spdrHoldingsFiles[fund]));
    },
    async quotes(symbols) {
      const body = await real.quotes(symbols);
      const quotes: unknown = JSON.parse(body);
      if (!Array.isArray(quotes)) return body;
      const now = clock();
      return JSON.stringify(
        quotes.map((quote: unknown) => {
          if (!isFields(quote) || typeof quote.symbol !== "string") {
            return quote;
          }
          const day = scenarioDay(scenario, quote.symbol, now);
          return day === undefined
            ? quote
            : patch(quote, day, numberOf(quote.regularMarketPrice));
        }),
      );
    },
    async news(symbol) {
      const body = await real.news(symbol);
      return overridden(symbol)
        ? newsAnswer(body, scenario, symbol, clock())
        : body;
    },
    searchNews: () =>
      Promise.resolve(JSON.stringify({ news: storiesBy(scenario, clock()) })),
    async fundamentals(symbol, now) {
      const body = await real.fundamentals(symbol, now);
      const day = scenarioDay(scenario, symbol, clock());
      if (day === undefined) return body;
      const answer: unknown = JSON.parse(body);
      if (!isFields(answer) || !isFields(answer.summary)) return body;
      const { price, financialData } = answer.summary;
      const realPrice =
        (isFields(price) ? numberOf(price.regularMarketPrice) : undefined) ??
        (isFields(financialData)
          ? numberOf(financialData.currentPrice)
          : undefined);
      const summary = Object.fromEntries(
        Object.entries(answer.summary).map(([name, module]) => [
          name,
          isFields(module) ? patch(module, day, realPrice) : module,
        ]),
      );
      return JSON.stringify({ ...answer, summary });
    },
  };
}
