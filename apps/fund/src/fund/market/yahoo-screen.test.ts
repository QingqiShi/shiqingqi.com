import { describe, expect, it } from "vitest";
import { z } from "zod";
import type { ScreenCriteria } from "./types.ts";
import { yahooScreen, type YahooScreener } from "./yahoo-screen.ts";

const CRITERIA: ScreenCriteria = {
  conditions: [
    { measure: "return_on_capital_pct", above: 20, below: null },
    { measure: "price_to_earnings", above: null, below: 30 },
    { measure: "ev_to_ebit", above: 0, below: 25 },
  ],
  moverMovePct: 7,
  moverMinMarketValueUsd: 0,
};

/** 2026-11-24 16:00 in New York, in Unix seconds. */
const CLOSE = Date.UTC(2026, 10, 24, 21, 0) / 1000;

function quote(symbol: string, movePct: number) {
  return {
    symbol,
    longName: `${symbol} Inc.`,
    marketCap: 5_000_000_000,
    regularMarketPrice: 50,
    regularMarketChangePercent: movePct,
    regularMarketTime: CLOSE,
    fiftyTwoWeekChangePercent: -12,
    trailingPE: 14,
    forwardPE: 11,
  };
}

const requestSchema = z.object({
  offset: z.number(),
  sortField: z.string(),
  query: z.unknown(),
});
type Request = z.infer<typeof requestSchema>;

/** A stand-in for the library that answers each screener request from `answer` and records it. */
function yahoo(
  answer: (request: Request) => { total: number; quotes: unknown[] },
) {
  const requests: Request[] = [];
  const yf: YahooScreener = {
    quote: () => Promise.resolve([]),
    _fetch: (_url, _params, options) => {
      const request = requestSchema.parse(
        JSON.parse(options.fetchOptions.body),
      );
      requests.push(request);
      return Promise.resolve({ finance: { result: [answer(request)] } });
    },
  };
  return { yf, requests };
}

const movers = (request: Request) => request.sortField === "percentchange";

describe("yahooScreen", () => {
  it("asks Yahoo for each condition as gt, lt or btwn on its field, with no size floor that no condition gives", async () => {
    const { yf, requests } = yahoo(() => ({ total: 0, quotes: [] }));

    await yahooScreen(yf, CRITERIA);

    const standing = requests.find((request) => !movers(request));
    const query = JSON.stringify(standing?.query);
    expect(query).toContain(
      '{"operator":"gt","operands":["returnontotalcapital.lasttwelvemonths",20]}',
    );
    expect(query).toContain(
      '{"operator":"lt","operands":["peratio.lasttwelvemonths",30]}',
    );
    expect(query).toContain(
      '{"operator":"btwn","operands":["lastclosetevebit.lasttwelvemonths",0,25]}',
    );
    for (const request of requests) {
      expect(JSON.stringify(request.query)).not.toContain("intradaymarketcap");
    }
  });

  it("gives the movers a market value floor when one is set", async () => {
    const { yf, requests } = yahoo(() => ({ total: 0, quotes: [] }));

    await yahooScreen(yf, {
      ...CRITERIA,
      moverMinMarketValueUsd: 1_000_000_000,
    });

    for (const request of requests.filter(movers)) {
      expect(JSON.stringify(request.query)).toContain(
        '{"operator":"gt","operands":["intradaymarketcap",1000000000]}',
      );
    }
  });

  it("reads every page of a long list and keeps the source's total, and lists the movers of both directions by the size of the move", async () => {
    const page = Array.from({ length: 250 }, (_, index) =>
      quote(`S${String(index)}`, 0),
    );
    const { yf } = yahoo((request) => {
      if (!movers(request)) {
        return {
          total: 4_120,
          quotes: request.offset < 1000 ? page : [],
        };
      }
      return JSON.stringify(request.query).includes('"lt"')
        ? { total: 1, quotes: [quote("DOWN", -15)] }
        : { total: 2, quotes: [quote("UP", 9), { symbol: "BARE" }] };
    });

    const screen = await yahooScreen(yf, CRITERIA);

    expect(screen.sessionDate).toBe("2026-11-24");
    expect(screen.standing.stocks).toHaveLength(1000);
    expect(screen.standing.total).toBe(4_120);
    expect(screen.movers.stocks.map(({ symbol }) => symbol)).toEqual([
      "DOWN",
      "UP",
    ]);
    expect(screen.movers.total).toBe(3);
  });
});
