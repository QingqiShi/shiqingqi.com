import { writeFile } from "node:fs/promises";
import type { SourceProvider } from "../types.ts";

export interface FakeSources {
  /** Recorded answers to a request to the SEC, by URL. */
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
  /** The URL. */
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
    getBytes: (url) =>
      answer({ kind: "getBytes", target: url }, sources.bytes?.[url]),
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
