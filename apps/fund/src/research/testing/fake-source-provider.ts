import { writeFile } from "node:fs/promises";
import type { SourceProvider } from "../types.ts";

export interface FakeSources {
  /** The recorded quotes answer, for any list of symbols. */
  quotes?: string;
  /** Recorded search answers, by symbol. */
  news?: Record<string, string>;
  /** Recorded search answers, by query. */
  searchNews?: Record<string, string>;
  /** Recorded earnings answers, by symbol. */
  earnings?: Record<string, string>;
  /** Recorded statements answers, by symbol. */
  fundamentals?: Record<string, string>;
  /** Recorded answers to a GET, a POST or a request to the SEC, by URL. */
  urls?: Record<string, string>;
  /** Recorded answers to a GET of bytes, by URL. */
  bytes?: Record<string, Uint8Array>;
  /** Files of the SEC to download, by URL. */
  downloads?: Record<string, Uint8Array>;
  /** When true, there is no identity for the SEC, as when `FUND_SEC_USER_AGENT` is not set. */
  noSecIdentity?: boolean;
  /** When true, every call fails, as when the source does not answer. */
  failing?: boolean;
}

export interface SourceCall {
  kind: keyof SourceProvider;
  /** The symbol or the URL. */
  target: string;
}

/** Research sources for tests that replay recorded answers, with the call log in `calls`. */
export function fakeSourceProvider(
  sources: FakeSources = {},
): SourceProvider & { calls: SourceCall[] } {
  const calls: SourceCall[] = [];
  function answer<T>(call: SourceCall, recorded: T | undefined): Promise<T> {
    calls.push(call);
    if (sources.failing) {
      return Promise.reject(new Error("The source did not answer (test)"));
    }
    if (recorded === undefined) {
      return Promise.reject(
        new Error(`No recorded answer for ${call.kind} ${call.target} (test)`),
      );
    }
    return Promise.resolve(recorded);
  }
  return {
    calls,
    quotes: (symbols) =>
      answer({ kind: "quotes", target: symbols.join(",") }, sources.quotes),
    news: (symbol) =>
      answer({ kind: "news", target: symbol }, sources.news?.[symbol]),
    searchNews: (query) =>
      answer(
        { kind: "searchNews", target: query },
        sources.searchNews?.[query],
      ),
    earnings: (symbol) =>
      answer({ kind: "earnings", target: symbol }, sources.earnings?.[symbol]),
    fundamentals: (symbol) =>
      answer(
        { kind: "fundamentals", target: symbol },
        sources.fundamentals?.[symbol],
      ),
    get: (url) => answer({ kind: "get", target: url }, sources.urls?.[url]),
    getBytes: (url) =>
      answer({ kind: "getBytes", target: url }, sources.bytes?.[url]),
    postJson: (url) =>
      answer({ kind: "postJson", target: url }, sources.urls?.[url]),
    sec: sources.noSecIdentity
      ? null
      : (url) => answer({ kind: "sec", target: url }, sources.urls?.[url]),
    secDownload: sources.noSecIdentity
      ? null
      : async (url, file) => {
          const bytes = await answer(
            { kind: "secDownload", target: url },
            sources.downloads?.[url],
          );
          await writeFile(file, bytes);
        },
  };
}
