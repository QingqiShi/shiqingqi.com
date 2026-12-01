import { mapLimited } from "../fund/market/map-limited.ts";
import { archiveFile } from "./archive-url.ts";
import { parseForm4, type Form4 } from "./parse-form4.ts";
import type { Filing } from "./parse-submissions.ts";
import { readDocument } from "./read-document.ts";
import { readSecCompany } from "./read-sec-company.ts";
import { readSubmissions } from "./read-submissions.ts";
import { ResearchError } from "./research-error.ts";
import type { SourceFailure } from "./source-failure.ts";
import type { ResearchContext } from "./types.ts";

const FORM4_SOURCE = "sec_form4";
const FORMS = new Set(["4", "4/A"]);
const MAX_FILINGS = 100;
const CONCURRENCY = 4;

const CODES: Record<string, string> = {
  P: "open market or private purchase",
  S: "open market or private sale",
  A: "grant or award from the company",
  D: "disposition to the company",
  F: "shares withheld or delivered to pay the exercise price or the tax",
  M: "exercise or conversion of a derivative security exempt under Rule 16b-3",
  C: "conversion of a derivative security",
  X: "exercise of an in-the-money or at-the-money derivative security",
  G: "gift",
  J: "other acquisition or disposition, described in a footnote",
};

const NOTE =
  "Form 4 and 4/A filings of the company's insiders, newest first, each read from its own XML. A transaction is one row of the non-derivative table (derivative: false) or the derivative table (derivative: true); holdings with no transaction are left out. shares and pricePerShare are as filed: a price is often a weighted average, explained in the cited footnotes. sharesOwnedAfter is what the owner holds after the row, directly or indirectly as ownership says. codes gives the meaning of the transaction codes; a code not listed there is in the SEC's instructions for Form 4. rule10b5One is the box that says the trades follow a Rule 10b5-1 plan.";

interface InsiderFiling extends Omit<Form4, "issuer"> {
  form: string;
  filedOn: string;
  accession: string;
  url: string;
  /** The raw file of the filing's XML. */
  file: string;
}

export interface InsiderTradesRead {
  company: { name: string; cik: string; ticker: string };
  source: string;
  fetchedAt: string;
  /** The raw files: the SEC's list of tickers and the company's submissions. Each filing names its own. */
  files: string[];
  note: string;
  codes: Record<string, string>;
  from: string;
  before: string | null;
  /** How many filings in the range were left out, beyond the newest 100. */
  leftOut?: number;
  filings: InsiderFiling[];
  /** Filings in which the company itself reports as an owner of another issuer's shares. */
  filingsAsOwner?: (InsiderFiling & { issuer: Form4["issuer"] })[];
  fetchFailures?: SourceFailure[];
}

function failure(filing: Filing, error: unknown): SourceFailure {
  return {
    source: FORM4_SOURCE,
    key: filing.url ?? filing.accession,
    error: error instanceof Error ? error.message : String(error),
    note: `Filing ${filing.accession} of ${filing.filedOn} is left out of this answer, because its XML could not be read. To try again, ask for insider_trades again.`,
  };
}

/**
 * The insider trades of a company from its Form 4 and 4/A filings with
 * `filedOn` in the range, newest first, at most 100. The list comes from the
 * submissions answer, fetched when `fetchDue` or `refresh` allows; each
 * filing's XML never changes, so it is fetched once. A filing whose XML
 * cannot be read is named in `fetchFailures`, and the others still answer.
 */
export async function readInsiderTrades(
  context: ResearchContext,
  {
    symbol,
    from,
    before,
    refresh,
  }: {
    symbol: string;
    from: string;
    before?: string;
    refresh: boolean;
  },
): Promise<InsiderTradesRead> {
  const company = await readSecCompany(context, symbol);
  const { document, fetchFailures } = await readSubmissions(context, {
    company,
    refresh,
    retry: `ask for insider_trades with symbols ["${company.ticker}"] and refresh: true`,
  });
  const matching = document.data.filings.filter(
    (filing) =>
      FORMS.has(filing.form) &&
      filing.filedOn >= from &&
      (before === undefined || filing.filedOn < before),
  );
  const chosen = matching.slice(0, MAX_FILINGS);
  const failures: SourceFailure[] = [];
  const read = await mapLimited(chosen, CONCURRENCY, async (filing) => {
    const url = filing.url;
    const name = filing.primaryDocument;
    if (url === null || name === null || !url.toLowerCase().endsWith(".xml")) {
      failures.push(failure(filing, new Error("The filing has no XML.")));
      return null;
    }
    let cause: unknown;
    try {
      const { document: form } = await readDocument(context, {
        source: FORM4_SOURCE,
        key: url,
        file: archiveFile(company.cik, filing.accession, name),
        refresh: false,
        fetchOnce: true,
        fetch: async () => {
          try {
            return await company.sec(url);
          } catch (error) {
            cause = error;
            throw error;
          }
        },
        parse: (body) => {
          try {
            return parseForm4(body);
          } catch (error) {
            cause = error;
            throw error;
          }
        },
        what: `the Form 4 ${filing.accession}`,
        retry: "ask for insider_trades again",
      });
      return { filing, url, file: form.file, form: form.data };
    } catch (error) {
      if (!(error instanceof ResearchError) && cause === undefined) throw error;
      failures.push(failure(filing, cause ?? error));
      return null;
    }
  });
  const filings: InsiderTradesRead["filings"] = [];
  const filingsAsOwner: NonNullable<InsiderTradesRead["filingsAsOwner"]> = [];
  for (const item of read) {
    if (!item) continue;
    const { issuer, ...form } = item.form;
    const entry = {
      form: item.filing.form,
      filedOn: item.filing.filedOn,
      accession: item.filing.accession,
      url: item.url,
      file: item.file,
      ...form,
    };
    if (issuer.cik === null || Number(issuer.cik) === company.cik) {
      filings.push(entry);
    } else {
      filingsAsOwner.push({ ...entry, issuer });
    }
  }
  const allFailures = [
    ...company.fetchFailures,
    ...fetchFailures,
    ...failures.sort((a, b) => a.key.localeCompare(b.key)),
  ];
  const leftOut = matching.length - chosen.length;
  return {
    company: {
      name: document.data.company.name,
      cik: company.cik10,
      ticker: company.ticker,
    },
    source: document.source,
    fetchedAt: document.fetchedAt,
    files: [company.tickersFile, document.file],
    note:
      leftOut > 0
        ? `${NOTE} leftOut filings in the range are older than these ${String(MAX_FILINGS)} and not in this answer: to read them, ask again with to set to the oldest filedOn here.`
        : NOTE,
    codes: CODES,
    from,
    before: before ?? null,
    ...(leftOut > 0 ? { leftOut } : {}),
    filings,
    ...(filingsAsOwner.length === 0 ? {} : { filingsAsOwner }),
    ...(allFailures.length === 0 ? {} : { fetchFailures: allFailures }),
  };
}
