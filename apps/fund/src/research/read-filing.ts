import { archiveFile, archiveUrl } from "./archive-url.ts";
import { parseFilingIndex, type FilingFile } from "./parse-filing-index.ts";
import { readDocument } from "./read-document.ts";
import { readSecCompany } from "./read-sec-company.ts";
import type { SourceFailure } from "./source-failure.ts";
import type { ResearchContext } from "./types.ts";

const FILING_INDEX_SOURCE = "sec_filing_index";

const NOTE =
  "The files of the filing as the SEC's index lists them. size is in bytes, null when the index gives none. lastModified is the SEC's time in New York, as the index gives it. filing_document saves a text file (htm, html, xml, txt, json) by its name.";

export interface FilingRead {
  company: { name: string; cik: string; ticker: string };
  accession: string;
  /** The address of the filing's index. */
  url: string;
  /** The raw files: the SEC's list of tickers and the filing's index. `files` is the filing's own list. */
  rawFiles: string[];
  fetchedAt: string;
  note: string;
  files: FilingFile[];
  fetchFailures?: SourceFailure[];
}

/**
 * The files of one filing, from its index in the SEC's archive under the
 * company of `symbol`. A filed index never changes, so it is fetched once.
 */
export async function readFiling(
  context: ResearchContext,
  { symbol, accession }: { symbol: string; accession: string },
): Promise<FilingRead> {
  const company = await readSecCompany(context, symbol);
  const url = archiveUrl(company.cik, accession, "index.json");
  const { document } = await readDocument(context, {
    source: FILING_INDEX_SOURCE,
    key: url,
    file: archiveFile(company.cik, accession, "index.json"),
    refresh: false,
    fetchOnce: true,
    fetch: () => company.sec(url),
    parse: parseFilingIndex,
    what: `the files of filing ${accession} of ${company.ticker} (check that the filings of ${company.ticker} list this accession)`,
    retry: `ask for filings again with symbols ["${company.ticker}"] and accession "${accession}"`,
  });
  return {
    company: {
      name: company.title,
      cik: company.cik10,
      ticker: company.ticker,
    },
    accession,
    url,
    rawFiles: [company.tickersFile, document.file],
    fetchedAt: document.fetchedAt,
    note: NOTE,
    files: document.data,
    ...(company.fetchFailures.length === 0
      ? {}
      : { fetchFailures: company.fetchFailures }),
  };
}
