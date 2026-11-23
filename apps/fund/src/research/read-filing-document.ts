import { archiveFile, archiveUrl } from "./archive-url.ts";
import { filingText } from "./filing-text.ts";
import { readDocument } from "./read-document.ts";
import { readSecCompany } from "./read-sec-company.ts";
import { ResearchError } from "./research-error.ts";
import {
  absolutePath,
  researchFile,
  writeAtomically,
} from "./research-file.ts";
import type { SourceFailure } from "./source-failure.ts";
import type { ResearchContext } from "./types.ts";

const FILING_DOCUMENT_SOURCE = "sec_filing_document";
const TEXT_EXTENSIONS = new Set(["htm", "html", "xml", "txt", "json"]);
/** How much of the text the answer shows; the whole text is in the file. */
const HEAD_CHARS = 1_500;

export interface FilingDocumentRead {
  company: { name: string; cik: string; ticker: string };
  accession: string;
  document: string;
  url: string;
  /** The raw files: the SEC's list of tickers and the document. */
  files: string[];
  fetchedAt: string;
  /** The document as plain text, relative to the research folder. */
  textFile: string;
  /** The size of `textFile` in UTF-8 bytes. */
  bytes: number;
  totalChars: number;
  /** The first characters of the text. */
  head: string;
  note: string;
  fetchFailures?: SourceFailure[];
}

/**
 * One document of a filing as text, from the SEC's archive under the
 * company of `symbol`. A filed document never changes, so it is fetched
 * once and stored as the SEC gave it. The whole text is saved as a file
 * next to it, under `sec/text/`, for the team to read and search.
 */
export async function readFilingDocument(
  context: ResearchContext,
  {
    symbol,
    accession,
    document: name,
  }: {
    symbol: string;
    accession: string;
    document: string;
  },
): Promise<FilingDocumentRead> {
  const extension = name.toLowerCase().split(".").at(-1) ?? "";
  if (!name.includes(".") || !TEXT_EXTENSIONS.has(extension)) {
    throw new ResearchError(
      "not_a_text_document",
      `${name} is not a text document. Only documents that end in .htm, .html, .xml, .txt or .json can be read; the filing's own list (filings with its accession) names its files.`,
    );
  }
  const company = await readSecCompany(context, symbol);
  const url = archiveUrl(company.cik, accession, name);
  const { document } = await readDocument(context, {
    source: FILING_DOCUMENT_SOURCE,
    key: url,
    file: archiveFile(company.cik, accession, name),
    refresh: false,
    fetchOnce: true,
    fetch: () => company.sec(url),
    parse: (body) => filingText(body, name),
    what: `${name} of filing ${accession} of ${company.ticker} (check the name in the filing's list of files)`,
    retry: "ask for the document again",
  });
  const text = document.data;
  const textFile = researchFile(
    ["sec", "text", String(company.cik), accession.replaceAll("-", "")],
    `${name}.txt`,
  );
  await writeAtomically(
    absolutePath(context.dir, textFile),
    text,
    new Date(document.fetchedAt),
  );
  return {
    company: {
      name: company.title,
      cik: company.cik10,
      ticker: company.ticker,
    },
    accession,
    document: name,
    url,
    files: [company.tickersFile, document.file],
    fetchedAt: document.fetchedAt,
    textFile,
    bytes: Buffer.byteLength(text),
    totalChars: text.length,
    head: text.slice(0, HEAD_CHARS),
    note: `The whole document as plain text is in textFile: HTML as lines without the hidden XBRL parts, XML as one element: value line for each value. head is its first ${String(HEAD_CHARS)} characters. Read and search the file with bash, for example with grep -n -i.`,
    ...(company.fetchFailures.length === 0
      ? {}
      : { fetchFailures: company.fetchFailures }),
  };
}
