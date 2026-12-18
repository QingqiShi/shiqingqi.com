import { z } from "zod";
import type { ScreenMeasure } from "../runner/runner-tool-inputs.ts";
import { MARKET_TIME_ZONE } from "../trading-terms.ts";
import { exchangeDate } from "./exchange-date.ts";
import type {
  MarketScreen,
  ScreenCondition,
  ScreenCriteria,
  ScreenedStock,
} from "./types.ts";
import { withRetries } from "./with-retries.ts";

const SCREENER_URL = "https://query1.finance.yahoo.com/v1/finance/screener";
/** Yahoo's codes for the NYSE and the three tiers of Nasdaq. */
const EXCHANGES = ["NYQ", "NMS", "NGM", "NCM"];
/** The most stocks that Yahoo gives in one answer. */
const PAGE = 250;
/** The most answers read for one list, so a list holds at most 1,000 stocks. */
const MAX_PAGES = 4;
/** Yahoo's field for each measure. Every figure is in the unit that the measure's name says. */
const FIELDS: Record<ScreenMeasure, string> = {
  market_value_usd: "intradaymarketcap",
  return_on_capital_pct: "returnontotalcapital.lasttwelvemonths",
  return_on_equity_pct: "returnonequity.lasttwelvemonths",
  gross_margin_pct: "grossprofitmargin.lasttwelvemonths",
  ebitda_margin_pct: "ebitdamargin.lasttwelvemonths",
  net_margin_pct: "netincomemargin.lasttwelvemonths",
  revenue_growth_pct: "totalrevenues1yrgrowth.lasttwelvemonths",
  quarterly_revenue_growth_pct: "quarterlyrevenuegrowth.quarterly",
  eps_growth_pct: "dilutedeps1yrgrowth.lasttwelvemonths",
  ev_to_ebit: "lastclosetevebit.lasttwelvemonths",
  ev_to_ebitda: "lastclosetevebitda.lasttwelvemonths",
  ev_to_revenue: "lastclosetevtotalrevenue.lasttwelvemonths",
  price_to_earnings: "peratio.lasttwelvemonths",
  price_to_book: "lastclosepricebookvalue.lasttwelvemonths",
  net_debt_to_ebitda: "netdebtebitda.lasttwelvemonths",
  year_change_pct: "fiftytwowkpercentchange",
};

type Query = { operator: string; operands: (Query | string | number)[] };

function all(...operands: Query[]): Query {
  return { operator: "and", operands };
}

function compare(
  operator: "eq" | "gt" | "lt" | "btwn",
  field: string,
  ...values: (string | number)[]
): Query {
  return { operator, operands: [field, ...values] };
}

const LISTED: Query[] = [
  compare("eq", "region", "us"),
  {
    operator: "or",
    operands: EXCHANGES.map((code) => compare("eq", "exchange", code)),
  },
];

function condition({ measure, above, below }: ScreenCondition): Query {
  const field = FIELDS[measure];
  if (above !== null && below !== null) {
    return compare("btwn", field, above, below);
  }
  if (above !== null) return compare("gt", field, above);
  if (below !== null) return compare("lt", field, below);
  throw new Error(`The condition on ${measure} has no bound.`);
}

const answerSchema = z.object({
  finance: z.object({
    result: z
      .array(z.object({ total: z.number(), quotes: z.array(z.unknown()) }))
      .min(1),
  }),
});

const rowSchema = z.object({
  symbol: z.string().min(1),
  longName: z.string().nullish(),
  shortName: z.string().nullish(),
  marketCap: z.number().positive().nullish(),
  regularMarketPrice: z.number().positive(),
  regularMarketChangePercent: z.number(),
  /** Unix seconds. */
  regularMarketTime: z.number(),
  fiftyTwoWeekChangePercent: z.number().nullish(),
  trailingPE: z.number().nullish(),
  forwardPE: z.number().nullish(),
  fiftyTwoWeekHigh: z.number().nullish(),
  fiftyTwoWeekLow: z.number().nullish(),
  averageDailyVolume3Month: z.number().nullish(),
  priceToBook: z.number().nullish(),
  epsTrailingTwelveMonths: z.number().nullish(),
});

interface Listed {
  stock: ScreenedStock;
  tradedAt: number;
}

function read(quote: unknown): Listed[] {
  const row = rowSchema.safeParse(quote);
  if (!row.success) return [];
  const data = row.data;
  return [
    {
      stock: {
        symbol: data.symbol,
        name: data.longName ?? data.shortName ?? data.symbol,
        marketValueUsd: data.marketCap ?? null,
        price: data.regularMarketPrice,
        movePct: data.regularMarketChangePercent,
        yearMovePct: data.fiftyTwoWeekChangePercent ?? null,
        trailingPe: data.trailingPE ?? null,
        forwardPe: data.forwardPE ?? null,
        fiftyTwoWeekHigh: data.fiftyTwoWeekHigh ?? null,
        fiftyTwoWeekLow: data.fiftyTwoWeekLow ?? null,
        averageDailyVolume3Month: data.averageDailyVolume3Month ?? null,
        priceToBook: data.priceToBook ?? null,
        epsTrailingTwelveMonths: data.epsTrailingTwelveMonths ?? null,
      },
      tradedAt: data.regularMarketTime,
    },
  ];
}

/** The part of the yahoo-finance2 library that the screen uses. */
export interface YahooScreener {
  quote: (symbols: string[]) => Promise<unknown>;
  _fetch: (
    url: string,
    params: Record<string, string>,
    options: {
      fetchOptions: {
        method: string;
        headers: Record<string, string>;
        body: string;
      };
    },
    func: "json",
    needsCrumb: boolean,
  ) => Promise<unknown>;
}

type Sort = { field: string; order: "asc" | "desc" };

async function page(
  yf: YahooScreener,
  query: Query,
  sort: Sort,
  offset: number,
) {
  const answer: unknown = await withRetries(() =>
    yf._fetch(
      SCREENER_URL,
      { lang: "en-US", region: "US", formatted: "false" },
      {
        fetchOptions: {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            size: PAGE,
            offset,
            sortField: sort.field,
            sortType: sort.order,
            quoteType: "equity",
            query,
            userId: "",
            userIdType: "guid",
          }),
        },
      },
      "json",
      true,
    ),
  );
  return answerSchema.parse(answer).finance.result[0];
}

async function list(
  yf: YahooScreener,
  query: Query,
  sort: Sort,
): Promise<{ listed: Listed[]; total: number }> {
  const listed: Listed[] = [];
  let total = 0;
  for (let pages = 0; pages < MAX_PAGES; pages++) {
    const answer = await page(yf, query, sort, pages * PAGE);
    total = answer.total;
    listed.push(...answer.quotes.flatMap(read));
    if (answer.quotes.length < PAGE || (pages + 1) * PAGE >= total) break;
  }
  return { listed, total };
}

/** Yahoo's screen of the stocks listed on the NYSE or Nasdaq, for `MarketProvider.screen`. */
export async function yahooScreen(
  yf: YahooScreener,
  criteria: ScreenCriteria,
): Promise<MarketScreen> {
  // The library fetches Yahoo's session cookie with the options of the call
  // that needs it, and Yahoo sets none on a POST. A quote is a GET that
  // fetches the cookie first.
  await withRetries(() => yf.quote(["SPY"]));
  const movers = [
    ...LISTED,
    ...(criteria.moverMinMarketValueUsd > 0
      ? [
          compare(
            "gt",
            FIELDS.market_value_usd,
            criteria.moverMinMarketValueUsd,
          ),
        ]
      : []),
  ];
  const [standing, up, down] = await Promise.all([
    list(yf, all(...LISTED, ...criteria.conditions.map(condition)), {
      field: FIELDS.market_value_usd,
      order: "desc",
    }),
    list(
      yf,
      all(...movers, compare("gt", "percentchange", criteria.moverMovePct)),
      { field: "percentchange", order: "desc" },
    ),
    list(
      yf,
      all(...movers, compare("lt", "percentchange", -criteria.moverMovePct)),
      { field: "percentchange", order: "asc" },
    ),
  ]);
  const lastTrade = Math.max(
    0,
    ...[standing, up, down].flatMap((part) =>
      part.listed.map(({ tradedAt }) => tradedAt),
    ),
  );
  return {
    sessionDate:
      lastTrade === 0
        ? null
        : exchangeDate(new Date(lastTrade * 1000), MARKET_TIME_ZONE),
    standing: {
      stocks: standing.listed.map(({ stock }) => stock),
      total: standing.total,
    },
    movers: {
      stocks: [...up.listed, ...down.listed]
        .map(({ stock }) => stock)
        .toSorted((a, b) => Math.abs(b.movePct) - Math.abs(a.movePct)),
      total: up.total + down.total,
    },
  };
}
