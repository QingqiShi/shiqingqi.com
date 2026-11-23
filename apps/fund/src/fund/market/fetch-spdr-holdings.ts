import { parseSpdrHoldings, type SpdrHoldings } from "./parse-spdr-holdings.ts";

/** State Street's daily holdings file of SPY, its S&P 500 fund. */
export const SPDR_HOLDINGS_URL =
  "https://www.ssga.com/us/en/intermediary/library-content/products/fund-data/etfs/us/holdings-daily-us-en-spy.xlsx";

/** Fetches SPY's holdings file and reads it. Throws with the HTTP status when the download fails. */
export async function fetchSpdrHoldings(
  fetch: typeof globalThis.fetch = globalThis.fetch,
): Promise<SpdrHoldings> {
  const response = await fetch(SPDR_HOLDINGS_URL, {
    headers: { "User-Agent": "research-client/1.0" },
    redirect: "follow",
  });
  if (!response.ok) {
    throw new Error(
      `The download of the holdings file failed with HTTP ${String(response.status)}.`,
    );
  }
  return parseSpdrHoldings(new Uint8Array(await response.arrayBuffer()));
}
