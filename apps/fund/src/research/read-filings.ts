import { INSIDER_FORMS } from "./insider-forms.ts";
import type { Filing, Submissions } from "./parse-submissions.ts";
import { readSecCompany } from "./read-sec-company.ts";
import { readSubmissions } from "./read-submissions.ts";
import type { SourceFailure } from "./source-failure.ts";
import type { ResearchContext } from "./types.ts";

export interface FilingsRead {
  company: Submissions["company"] & { ticker: string };
  source: string;
  fetchedAt: string;
  /** The raw files: the SEC's list of tickers and the company's submissions. */
  files: string[];
  note: string;
  /** The forms asked for; null when none were. */
  forms: string[] | null;
  /** The insider forms left out because no forms were asked for. */
  insiderFormsLeftOut?: readonly string[];
  /** How many filings matched before the limit. */
  matching: number;
  /** By form, over every recent filing. */
  formCounts: Record<string, number>;
  /** The date of the oldest filing in the SEC's list of recent filings. */
  earliestFiledOn: string | null;
  /** Newest first. */
  filings: Filing[];
  fetchFailures?: SourceFailure[];
}

/**
 * The recent filings of a company with the SEC, newest first, from the
 * SEC's submissions answer, fetched when `fetchDue` or `refresh` allows.
 * Without `forms`, the insider forms are left out.
 */
export async function readFilings(
  context: ResearchContext,
  {
    symbol,
    forms,
    from,
    before,
    limit,
    refresh,
  }: {
    symbol: string;
    forms?: readonly string[];
    from?: string;
    before?: string;
    limit: number;
    refresh: boolean;
  },
): Promise<FilingsRead> {
  const company = await readSecCompany(context, symbol);
  const { document, fetchFailures } = await readSubmissions(context, {
    company,
    refresh,
    retry: `ask for filings with symbols ["${company.ticker}"] and refresh: true`,
  });
  const { filings, hasOlderFiles } = document.data;
  const wanted = forms
    ? new Set(forms.map((form) => form.trim().toUpperCase()))
    : null;
  const insider = new Set(INSIDER_FORMS);
  const matching = filings.filter(
    (filing) =>
      (wanted
        ? wanted.has(filing.form.toUpperCase())
        : !insider.has(filing.form)) &&
      (from === undefined || filing.filedOn >= from) &&
      (before === undefined || filing.filedOn < before),
  );
  const formCounts: Record<string, number> = {};
  for (const filing of [...filings].sort((a, b) =>
    a.form.localeCompare(b.form),
  )) {
    formCounts[filing.form] = (formCounts[filing.form] ?? 0) + 1;
  }
  const earliestFiledOn = filings.reduce<string | null>(
    (earliest, filing) =>
      earliest === null || filing.filedOn < earliest
        ? filing.filedOn
        : earliest,
    null,
  );
  const notes = [
    "Filings are newest first. filedOn is the filing date; acceptedAt is the instant the SEC accepted it. items lists the items of an 8-K, such as 2.02 for results of operations. url is the primary document; filings with an accession lists every file of a filing, such as an exhibit with the press release, and filing_document saves one as text. The list holds the filings the company made and the filings other parties made about it: a Schedule 13G or 13D can be a holder's report of its stake in this company, or this company's report of its stake in another issuer, so read the document to see the issuer and the reporting person.",
  ];
  if (!wanted) {
    notes.push(
      "The insider forms in insiderFormsLeftOut are left out because no forms were asked for: insider_trades reads the Form 4 trades, or give forms to list them.",
    );
  }
  if (hasOlderFiles) {
    notes.push(
      `Only the SEC's list of recent filings is read: filings before ${earliestFiledOn ?? "its oldest one"} are not included.`,
    );
  }
  return {
    company: { ...document.data.company, ticker: company.ticker },
    source: document.source,
    fetchedAt: document.fetchedAt,
    files: [company.tickersFile, document.file],
    note: notes.join(" "),
    forms: wanted ? [...wanted] : null,
    ...(wanted ? {} : { insiderFormsLeftOut: INSIDER_FORMS }),
    matching: matching.length,
    formCounts,
    earliestFiledOn,
    filings: matching.slice(0, limit),
    ...(company.fetchFailures.length + fetchFailures.length === 0
      ? {}
      : { fetchFailures: [...company.fetchFailures, ...fetchFailures] }),
  };
}
