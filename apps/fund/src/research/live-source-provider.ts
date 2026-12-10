import { createWriteStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { withRetries } from "../fund/market/with-retries.ts";
import { decodeBody } from "./decode-body.ts";
import { requestQueue } from "./request-queue.ts";
import type { SourceProvider } from "./types.ts";

const USER_AGENT = "research-client/1.0";
const TIMEOUT_MS = 30_000;
const SEC_HOSTS = new Set(["www.sec.gov", "data.sec.gov"]);
// The SEC allows at most 10 requests a second from one client. This queue
// is module state, so that all providers of this server instance share it.
const secTurn = requestQueue(125);
// A data set of the SEC is about 100 MB, much larger than an answer that `send` reads, so a download gets a longer timeout.
const DOWNLOAD_TIMEOUT_MS = 180_000;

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

async function send(url: string, userAgent: string): Promise<string> {
  const response = await fetch(url, {
    headers: { "User-Agent": userAgent },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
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

// The SEC blocks a client that repeats a request after the SEC refused it,
// so a 4xx answer is not retried.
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
 * The research sources over the network, by plain HTTP. A request to the
 * SEC sends `secUserAgent` (`FUND_SEC_USER_AGENT`) and waits in one queue.
 * Without `secUserAgent`, the SEC is never called.
 */
export function liveSourceProvider({
  secUserAgent,
}: {
  secUserAgent?: string;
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
      () => secTurn(() => send(url, secUserAgent)),
      retryableAtSec,
    );
  };
  return {
    getBytes: (url) => withRetries(() => sendForBytes(url)),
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
