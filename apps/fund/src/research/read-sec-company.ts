import { parseSecTickers, type SecCompany } from "./parse-sec-tickers.ts";
import { readDocument } from "./read-document.ts";
import { requireSec } from "./require-sec.ts";
import { ResearchError } from "./research-error.ts";
import { researchFile } from "./research-file.ts";
import type { SourceFailure } from "./source-failure.ts";
import type { ResearchContext } from "./types.ts";

const TICKERS_SOURCE = "sec_tickers";
const TICKERS_URL = "https://www.sec.gov/files/company_tickers.json";

export interface SecCompanyRead extends SecCompany {
  /** The CIK as 10 digits, as `data.sec.gov` names it. */
  cik10: string;
  /** The provider's way to the SEC. */
  sec: (url: string) => Promise<string>;
  /** The raw file of the SEC's list of tickers. */
  tickersFile: string;
  fetchFailures: SourceFailure[];
}

/**
 * The company with ticker `symbol` in the SEC's own ticker file, fetched
 * when `fetchDue` says so. Any company in that file can be asked for.
 * Denies the read first when there is no identity to send to the SEC.
 */
export async function readSecCompany(
  { dir, provider, now }: ResearchContext,
  symbol: string,
): Promise<SecCompanyRead> {
  const sec = requireSec(provider);
  const { document, fetchFailures } = await readDocument(
    { dir, now },
    {
      source: TICKERS_SOURCE,
      key: "company_tickers",
      file: researchFile(["sec"], "company_tickers.json"),
      policy: "daily",
      fetch: () => sec(TICKERS_URL),
      parse: parseSecTickers,
      what: "the SEC's list of tickers",
      retry: "call the tool again later",
    },
  );
  const ticker = symbol.trim().toUpperCase();
  const company = document.data.get(ticker);
  if (!company) {
    throw new ResearchError(
      "unknown_symbol",
      `${ticker} is not a ticker in the SEC's list of companies, so nothing is fetched. Use the ticker as the exchange lists it, with a dash for a share class, such as BRK-B.`,
    );
  }
  return {
    ...company,
    cik10: String(company.cik).padStart(10, "0"),
    sec,
    tickersFile: document.file,
    fetchFailures,
  };
}
