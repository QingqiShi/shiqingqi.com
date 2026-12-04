import { parseDay } from "../fund/ledger/add-days.ts";
import { addSessions } from "../fund/market/add-sessions.ts";
import { mapLimited } from "../fund/market/map-limited.ts";
import { newYorkDay } from "./fetch-due.ts";
import { instantAsGiven } from "./instant-as-given.ts";
import type { NewsItem } from "./parse-news.ts";
import { readQuotes } from "./read-market-overview.ts";
import { readNews, readSearchNews } from "./read-news.ts";
import { ResearchError } from "./research-error.ts";
import type { ResearchContext } from "./types.ts";

const CLOSE_HOUR = 16;
const HOUR_MS = 3_600_000;
const MOVERS = 10;
const STORIES_PER_MOVER = 5;
const CONCURRENCY = 4;

/** Market-wide searches whose stories together make the headlines. */
export const MARKET_NEWS_QUERIES = ["stocks", "earnings", "stock market today"];

const EXTENDED_HOURS = [
  { hours: "pre-market", prefix: "preMarket" },
  { hours: "after-hours", prefix: "postMarket" },
] as const;

const NOTE =
  "The window runs from since, the close before the last session, to now: it holds the last session and the trading and news since its close. A move of the last session is from the close before it to its close, or to now while it trades; an extended-hours move is from the last close to the latest pre-market or after-hours trade, which can be thin. Each mover's news is the newest 5 of the provider's stories about it within the window, and newsInWindow counts them all; the news dataset gives the rest. The headlines are the newest stories of a few market-wide searches, each at most about 50, so on a busy day they reach back only a few hours: searches says how far each one reaches. inSp500 lists a headline's companies that are in the S&P 500.";

const hourInNewYork = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  hour: "2-digit",
  hourCycle: "h23",
});

/** The instant of the regular close, 16:00 in New York, of `day`. */
export function closeOf(day: string): Date {
  const inWinter = parseDay(day) + (CLOSE_HOUR + 5) * HOUR_MS;
  return Number(hourInNewYork.format(inWinter)) === CLOSE_HOUR
    ? new Date(inWinter)
    : new Date(inWinter - HOUR_MS);
}

function timeOf(value: unknown): number | null {
  const given = instantAsGiven(value);
  if (typeof given !== "string") return null;
  const time = Date.parse(given);
  return Number.isNaN(time) ? null : time;
}

/** The items published at or after `since`, newest first, each with its time as an ISO instant. */
function inWindow(items: readonly NewsItem[], since: number) {
  return items
    .flatMap((item) => {
      const time = timeOf(item.publishedAt);
      return time === null || time < since
        ? []
        : [{ ...item, publishedAt: new Date(time).toISOString() }];
    })
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
}

interface Move {
  symbol: string;
  name: unknown;
  sector: string | null;
  changePercent: number;
  price: number | null;
  /** An ISO instant: the trade the move is to. */
  at: string;
}

function ranked<T extends Move>(moves: readonly T[]) {
  const byChange = [...moves].sort((a, b) => b.changePercent - a.changePercent);
  return {
    gainers: byChange.filter((move) => move.changePercent > 0).slice(0, MOVERS),
    losers: byChange
      .filter((move) => move.changePercent < 0)
      .reverse()
      .slice(0, MOVERS),
  };
}

/**
 * The biggest moves in the S&P 500 in the last session and in the trading
 * since its close, each with its stories since the close before that
 * session, and the newest stories of market-wide searches in that window.
 * The quotes, each mover's news and each search are fetched anew.
 */
export async function readMarketNews(context: ResearchContext) {
  const quotes = await readQuotes(context);
  const regularTime = new Map(
    quotes.wanted.flatMap((symbol) => {
      const time = timeOf(quotes.quoteOf(symbol)?.regularMarketTime);
      return time === null ? [] : [[symbol, time] as const];
    }),
  );
  if (regularTime.size === 0) {
    throw new ResearchError(
      "source_unavailable",
      "The quotes of the S&P 500 give no time of a trade, so there is no last session to measure moves in. Ask again later.",
    );
  }
  const lastSession = newYorkDay(new Date(Math.max(...regularTime.values())));
  const since = closeOf(addSessions(lastSession, -1)).getTime();
  const moveOf = (
    symbol: string,
    changePercent: unknown,
    price: unknown,
    at: number,
  ): Move[] =>
    typeof changePercent === "number" && Number.isFinite(changePercent)
      ? [
          {
            symbol,
            name: quotes.quoteOf(symbol)?.shortName ?? null,
            sector: quotes.sectorOf(symbol),
            changePercent,
            price: typeof price === "number" ? price : null,
            at: new Date(at).toISOString(),
          },
        ]
      : [];
  const sessionMoves = [...regularTime].flatMap(([symbol, time]) => {
    const quote = quotes.quoteOf(symbol) ?? {};
    return newYorkDay(new Date(time)) === lastSession
      ? moveOf(
          symbol,
          quote.regularMarketChangePercent,
          quote.regularMarketPrice,
          time,
        )
      : [];
  });
  const extendedMoves = [...regularTime].flatMap(([symbol, closeTime]) => {
    const quote = quotes.quoteOf(symbol) ?? {};
    let latest: { time: number; part: (typeof EXTENDED_HOURS)[number] } | null =
      null;
    for (const part of EXTENDED_HOURS) {
      const time = timeOf(quote[`${part.prefix}Time`]);
      if (time !== null && time > closeTime && time > (latest?.time ?? 0)) {
        latest = { time, part };
      }
    }
    if (latest === null) return [];
    const { time, part } = latest;
    return moveOf(
      symbol,
      quote[`${part.prefix}ChangePercent`],
      quote[`${part.prefix}Price`],
      time,
    ).map((move) => ({ ...move, hours: part.hours }));
  });
  const session = ranked(sessionMoves);
  const extended = ranked(extendedMoves);

  const unavailable: Record<string, string> = {};
  const attempt = async <T>(what: string, read: () => Promise<T>) => {
    try {
      return await read();
    } catch (error) {
      if (!(error instanceof ResearchError)) throw error;
      unavailable[what] = error.message;
      return null;
    }
  };
  const moverSymbols = [
    ...new Set(
      [session, extended].flatMap(({ gainers, losers }) =>
        [...gainers, ...losers].map((mover) => mover.symbol),
      ),
    ),
  ];
  // One read for each symbol, so that a symbol the source gives nothing for
  // leaves out only its own news.
  const newsReads = await mapLimited(moverSymbols, CONCURRENCY, (symbol) =>
    attempt(`news of ${symbol}`, () =>
      readNews(context, { symbols: [symbol] }),
    ),
  );
  const newsOf = new Map(
    moverSymbols.map((symbol, index) => [
      symbol,
      inWindow(newsReads[index]?.news[symbol]?.items ?? [], since),
    ]),
  );
  const withNews = <T extends Move>(moves: readonly T[]) =>
    moves.map((mover) => {
      const stories = newsOf.get(mover.symbol) ?? [];
      return {
        ...mover,
        newsInWindow: stories.length,
        news: stories
          .slice(0, STORIES_PER_MOVER)
          .map(({ title, publisher, link, publishedAt }) => ({
            title,
            publisher,
            link,
            publishedAt,
          })),
      };
    });

  const searched = (
    await mapLimited(MARKET_NEWS_QUERIES, CONCURRENCY, (query) =>
      attempt(`search "${query}"`, async () => ({
        query,
        ...(await readSearchNews(context, query)),
      })),
    )
  ).filter((read) => read !== null);
  const inIndex = new Set(quotes.wanted);
  const headlines = new Map(
    inWindow(
      searched.flatMap((read) => read.items),
      since,
    ).map((item) => [
      String(item.link ?? item.title),
      {
        title: item.title,
        publisher: item.publisher,
        link: item.link,
        publishedAt: item.publishedAt,
        relatedTickers: item.relatedTickers,
        inSp500: item.relatedTickers.filter((ticker) => inIndex.has(ticker)),
      },
    ]),
  );
  const searches = searched.map(({ query, items }) => {
    const times = items.flatMap((item) => timeOf(item.publishedAt) ?? []);
    return {
      query,
      stories: items.length,
      reachesBackTo:
        times.length === 0 ? null : new Date(Math.min(...times)).toISOString(),
    };
  });
  const fetchFailures = [
    ...quotes.fetchFailures,
    ...newsReads.flatMap((read) => read?.fetchFailures ?? []),
    ...searched.flatMap((read) => read.fetchFailures),
  ];

  return {
    source: "yahoo",
    note: NOTE,
    since: new Date(since).toISOString(),
    lastSession,
    fetchedAt: quotes.fetchedAt,
    movers: {
      lastSession: {
        gainers: withNews(session.gainers),
        losers: withNews(session.losers),
      },
      ...(extendedMoves.length === 0
        ? {}
        : {
            extendedHours: {
              gainers: withNews(extended.gainers),
              losers: withNews(extended.losers),
            },
          }),
    },
    headlines: [...headlines.values()],
    searches,
    files: [
      ...quotes.files,
      ...newsReads.flatMap((read) =>
        Object.values(read?.news ?? {}).map((found) => found.file),
      ),
      ...searched.map((read) => read.file),
    ],
    ...(Object.keys(unavailable).length === 0 ? {} : { unavailable }),
    ...(fetchFailures.length === 0 ? {} : { fetchFailures }),
  };
}
