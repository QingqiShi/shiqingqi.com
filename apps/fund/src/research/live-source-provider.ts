import { createWriteStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import YahooFinance from "yahoo-finance2";
import { z } from "zod";
import { withRetries } from "../fund/market/with-retries.ts";
import { decodeBody } from "./decode-body.ts";
import { requestQueue } from "./request-queue.ts";
import type { SourceProvider } from "./types.ts";

const USER_AGENT = "research-client/1.0";
const TIMEOUT_MS = 30_000;
// The library gives no maximum for this count. The source answers with
// fewer stories than this number (48 for a count of 200), so the platform
// gets all the stories that the source gives.
const NEWS_COUNT = 200;
// The source sometimes answers a search with no stories for a while, also
// for a company with dozens, and then gives them again. An answer that is
// still empty fails, so that it does not replace the stored stories.
const EMPTY_SEARCH_PAUSES_MS = [5_000, 20_000];
const withStories = z.object({ news: z.array(z.unknown()).min(1) });
const EARNINGS_MODULES = ["earningsHistory", "earnings"] as const;
const SEC_HOSTS = new Set(["www.sec.gov", "data.sec.gov"]);
// The SEC allows at most 10 requests a second from one client. This queue
// is module state, so that all providers of this server instance share it.
const secTurn = requestQueue(125);
// A data set of the SEC is about 100 MB, much more than an answer that `send` reads.
const DOWNLOAD_TIMEOUT_MS = 180_000;
const SUMMARY_MODULES = [
  "calendarEvents",
  "defaultKeyStatistics",
  "earningsTrend",
  "financialData",
  "price",
  "summaryDetail",
] as const;
const YEAR_MS = 365 * 24 * 60 * 60 * 1000;

class HttpStatusError extends Error {
  readonly status: number;

  constructor(host: string, status: number) {
    super(`${host} answered HTTP ${String(status)}`);
    this.status = status;
  }
}

async function sendForBytes(url: string): Promise<Uint8Array> {
  const response = await fetch(url, {
    headers: { "User-Agent": USER_AGENT },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new HttpStatusError(new URL(url).host, response.status);
  }
  return new Uint8Array(await response.arrayBuffer());
}

async function send(
  url: string,
  { userAgent, json }: { userAgent: string; json?: unknown },
): Promise<string> {
  const response = await fetch(
    url,
    json === undefined
      ? {
          headers: { "User-Agent": userAgent },
          signal: AbortSignal.timeout(TIMEOUT_MS),
        }
      : {
          method: "POST",
          headers: {
            "User-Agent": userAgent,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(json),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        },
  );
  if (!response.ok) {
    throw new HttpStatusError(new URL(url).host, response.status);
  }
  return decodeBody(
    new Uint8Array(await response.arrayBuffer()),
    response.headers.get("content-type"),
  );
}

function isSecUrl(url: string): boolean {
  return SEC_HOSTS.has(new URL(url).host);
}

// The SEC blocks a client that sends requests again after it refused them,
// so do not retry an answer of the 4xx range.
function retryableAtSec(error: unknown): boolean {
  return !(
    error instanceof HttpStatusError &&
    error.status >= 400 &&
    error.status < 500
  );
}

async function downloadOnce(
  url: string,
  file: string,
  userAgent: string,
): Promise<void> {
  const response = await fetch(url, {
    headers: { "User-Agent": userAgent, "Accept-Encoding": "identity" },
    signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
  });
  if (!response.ok || !response.body) {
    throw new HttpStatusError(new URL(url).host, response.status);
  }
  const expected = response.headers.get("content-length");
  const body: AsyncIterable<Uint8Array> = response.body;
  await pipeline(Readable.from(body), createWriteStream(file));
  const { size } = await stat(file);
  if (expected !== null && size !== Number(expected)) {
    throw new Error(
      `The download of ${url} stopped at ${String(size)} of ${expected} bytes.`,
    );
  }
}

/**
 * The research sources over the network: Yahoo Finance through
 * `yahoo-finance2` without validation, stored as the JSON of what the
 * library gives, and plain HTTP for the rest. A request to the SEC sends
 * `secUserAgent` (`FUND_SEC_USER_AGENT`) and waits its turn in one queue;
 * without `secUserAgent` the SEC is never called.
 */
export function liveSourceProvider({
  secUserAgent,
  yf = new YahooFinance({ suppressNotices: ["yahooSurvey"] }),
}: {
  secUserAgent?: string;
  yf?: InstanceType<typeof YahooFinance>;
} = {}): SourceProvider {
  const sec = (url: string) => {
    if (!isSecUrl(url)) {
      return Promise.reject(new Error(`${url} is not an address of the SEC`));
    }
    if (!secUserAgent) {
      return Promise.reject(
        new Error("Set FUND_SEC_USER_AGENT to use the SEC's EDGAR."),
      );
    }
    return withRetries(
      () => secTurn(() => send(url, { userAgent: secUserAgent })),
      retryableAtSec,
    );
  };
  const search = async (query: string) => {
    for (let attempt = 0; ; attempt++) {
      const answer = await withRetries(() =>
        yf.search(
          query,
          { newsCount: NEWS_COUNT, quotesCount: 0 },
          { validateResult: false },
        ),
      );
      if (withStories.safeParse(answer).success) return JSON.stringify(answer);
      const pause = EMPTY_SEARCH_PAUSES_MS.at(attempt);
      if (pause === undefined) {
        throw new Error(
          `The source gave no stories for ${query} in ${String(attempt + 1)} tries; it sometimes does so for a while`,
        );
      }
      await new Promise((resolve) => setTimeout(resolve, pause));
    }
  };
  return {
    quotes: async (symbols) =>
      JSON.stringify(
        await withRetries(() =>
          yf.quote([...symbols], {}, { validateResult: false }),
        ),
      ),
    news: search,
    searchNews: search,
    earnings: async (symbol) =>
      JSON.stringify(
        await withRetries(() =>
          yf.quoteSummary(
            symbol,
            { modules: [...EARNINGS_MODULES] },
            { validateResult: false },
          ),
        ),
      ),
    async fundamentals(symbol, now) {
      // The library rejects trailing rows (period type `TTM`) when it
      // validates, so the statements are read without validation.
      const statements = (
        type: "quarterly" | "annual" | "trailing",
        years: number,
      ) =>
        withRetries(() =>
          yf.fundamentalsTimeSeries(
            symbol,
            {
              period1: new Date(now.getTime() - years * YEAR_MS),
              period2: now,
              type,
              module: "all",
            },
            { validateResult: false },
          ),
        );
      const summary = await withRetries(() =>
        yf.quoteSummary(symbol, { modules: [...SUMMARY_MODULES] }),
      );
      const quarterly: unknown = await statements("quarterly", 3);
      const annual: unknown = await statements("annual", 5);
      const trailing: unknown = await statements("trailing", 2);
      return JSON.stringify({ summary, quarterly, annual, trailing });
    },
    get: (url) =>
      isSecUrl(url)
        ? sec(url)
        : withRetries(() => send(url, { userAgent: USER_AGENT })),
    getBytes: (url) => withRetries(() => sendForBytes(url)),
    // Do not retry a POST: the BLS keyless interface counts each request
    // against a small daily limit, also a request that fails.
    postJson: (url, body) => send(url, { userAgent: USER_AGENT, json: body }),
    sec: secUserAgent ? sec : null,
    secDownload: secUserAgent
      ? (url, file) => {
          if (!isSecUrl(url)) {
            return Promise.reject(
              new Error(`${url} is not an address of the SEC`),
            );
          }
          return withRetries(
            () => secTurn(() => downloadOnce(url, file, secUserAgent)),
            retryableAtSec,
          );
        }
      : null,
  };
}
