import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  closeOf,
  MARKET_NEWS_QUERIES,
  readMarketNews,
} from "./read-market-news.ts";
import { spdrHoldingsUrl } from "./read-spdr-holdings.ts";
import { SECTOR_FUNDS } from "./sector-funds.ts";
import { fakeSourceProvider } from "./testing/fake-source-provider.ts";
import { HOLDINGS_HEADER, sheetXml } from "./testing/sheet-xml.ts";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "market-news-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

const holdings = (fund: string, tickers: readonly string[]) =>
  sheetXml([
    [1, ["Fund Name:", `SPDR ${fund}`]],
    [2, ["Ticker Symbol:", fund.toUpperCase()]],
    [3, ["Holdings:", "As of 27-Nov-2026"]],
    [5, HOLDINGS_HEADER],
    ...tickers.map((ticker, row): [number, string[]] => [
      6 + row,
      [ticker, ticker, "000000000", "0000000", "1", "-", "1", "USD"],
    ]),
  ]);

const story = (title: string, at: string, tickers: string[]) => ({
  title,
  publisher: "Wire",
  link: `https://news.example/${encodeURIComponent(title)}`,
  providerPublishTime: at,
  type: "STORY",
  relatedTickers: tickers,
});

const search = (...stories: ReturnType<typeof story>[]) =>
  JSON.stringify({ news: stories });

describe("closeOf", () => {
  it("is 16:00 in New York in summer and in winter", () => {
    expect(closeOf("2026-07-01").toISOString()).toBe(
      "2026-07-01T20:00:00.000Z",
    );
    expect(closeOf("2026-12-01").toISOString()).toBe(
      "2026-12-01T21:00:00.000Z",
    );
  });
});

describe("readMarketNews", () => {
  it("ranks the moves of the last session and of the trading since, and keeps the news since the close before that session", async () => {
    const friday = "2026-11-27T18:00:00Z";
    const monday = "2026-11-30T10:00:00Z";
    const old = "2026-11-25T20:00:00Z";
    const thanksgiving = "2026-11-26T15:00:00Z";
    const provider = fakeSourceProvider({
      quotes: JSON.stringify([
        {
          symbol: "AAPL",
          shortName: "Apple",
          regularMarketTime: friday,
          regularMarketChangePercent: 3,
          regularMarketPrice: 200,
          preMarketTime: monday,
          preMarketChangePercent: -4,
          preMarketPrice: 192,
        },
        {
          symbol: "XOM",
          regularMarketTime: friday,
          regularMarketChangePercent: -2,
          postMarketTime: "2026-11-27T19:00:00Z",
          postMarketChangePercent: 1,
        },
        {
          symbol: "MSFT",
          regularMarketTime: friday,
          regularMarketChangePercent: 1,
          preMarketTime: "2026-11-27T13:00:00Z",
          preMarketChangePercent: 9,
        },
        {
          symbol: "HALT",
          regularMarketTime: "2026-11-20T21:00:00Z",
          regularMarketChangePercent: 30,
        },
      ]),
      news: {
        AAPL: search(
          story("Apple before the window", old, ["AAPL"]),
          story("Apple on Thanksgiving", thanksgiving, ["AAPL"]),
        ),
        MSFT: search(),
      },
      searchNews: {
        [MARKET_NEWS_QUERIES[0]]: search(
          story("Markets slide", monday, ["^GSPC", "AAPL", "TSLA"]),
          story("Last week", old, ["XOM"]),
        ),
        [MARKET_NEWS_QUERIES[1]]: search(
          story("Markets slide", monday, ["^GSPC", "AAPL", "TSLA"]),
          story("Oil holds", thanksgiving, ["XOM"]),
        ),
      },
      bytes: Object.fromEntries([
        [
          spdrHoldingsUrl("spy"),
          holdings("spy", ["AAPL", "XOM", "MSFT", "HALT"]),
        ] as const,
        ...SECTOR_FUNDS.map(({ fund }): [string, Uint8Array] => [
          spdrHoldingsUrl(fund),
          holdings(fund, []),
        ]),
      ]),
    });

    const read = await readMarketNews({
      dir,
      provider,
      now: new Date("2026-11-30T11:00:00Z"),
    });

    expect(read.lastSession).toBe("2026-11-27");
    expect(read.since).toBe("2026-11-25T21:00:00.000Z");
    const symbols = (moves: readonly { symbol: string }[]) =>
      moves.map((move) => move.symbol);
    expect(symbols(read.movers.lastSession.gainers)).toEqual(["AAPL", "MSFT"]);
    expect(symbols(read.movers.lastSession.losers)).toEqual(["XOM"]);
    expect(read.movers.extendedHours?.gainers).toEqual([
      expect.objectContaining({ symbol: "XOM", hours: "after-hours" }),
    ]);
    expect(read.movers.extendedHours?.losers).toEqual([
      expect.objectContaining({
        symbol: "AAPL",
        hours: "pre-market",
        changePercent: -4,
        price: 192,
      }),
    ]);
    expect(read.movers.lastSession.gainers[0]).toMatchObject({
      newsInWindow: 1,
      news: [{ title: "Apple on Thanksgiving" }],
    });
    expect(Object.keys(read.unavailable ?? {}).sort()).toEqual([
      "news of XOM",
      `search "${MARKET_NEWS_QUERIES[2]}"`,
    ]);
    expect(
      read.headlines.map(({ title, inSp500 }) => ({ title, inSp500 })),
    ).toEqual([
      { title: "Markets slide", inSp500: ["AAPL"] },
      { title: "Oil holds", inSp500: ["XOM"] },
    ]);
  });
});
