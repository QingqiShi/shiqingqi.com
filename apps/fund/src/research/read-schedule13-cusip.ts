import { archiveFile } from "./archive-url.ts";
import { parseSchedule13 } from "./parse-schedule13.ts";
import { readDocument } from "./read-document.ts";
import type { SecCompanyRead } from "./read-sec-company.ts";
import { readSubmissions } from "./read-submissions.ts";
import { ResearchError } from "./research-error.ts";
import type { SourceFailure } from "./source-failure.ts";
import type { ResearchContext } from "./types.ts";

const SCHEDULE13_SOURCE = "sec_schedule13";
const FORMS = new Set([
  "SCHEDULE 13G",
  "SCHEDULE 13G/A",
  "SCHEDULE 13D",
  "SCHEDULE 13D/A",
]);
const MAX_FILINGS = 5;

export interface Schedule13Cusip {
  cusip: string;
  /** The other CUSIPs that the same filing names, which are not used. */
  otherCusips: string[];
  classTitle: string | null;
  issuerName: string | null;
  filing: { form: string; accession: string; filedOn: string };
  /** The raw files: the company's submissions and the filing's XML. */
  files: string[];
  fetchFailures: SourceFailure[];
}

/**
 * The CUSIP of `company`'s stock as a holder's Schedule 13G or 13D names
 * it: the newest such filings in the SEC's recent filings of the company
 * whose primary document is XML, at most 5, are read until one has the
 * company as its issuer. A filing never changes, so each is fetched once.
 * Refuses with `cusip_not_found` when none names one.
 */
export async function readSchedule13Cusip(
  context: ResearchContext,
  { company, retry }: { company: SecCompanyRead; retry: string },
): Promise<Schedule13Cusip> {
  const { document, fetchFailures } = await readSubmissions(context, {
    company,
    refresh: false,
    retry,
  });
  const chosen = document.data.filings
    .filter(
      (filing) =>
        FORMS.has(filing.form) && filing.url?.toLowerCase().endsWith(".xml"),
    )
    .slice(0, MAX_FILINGS);
  const errors: string[] = [];
  for (const filing of chosen) {
    const url = filing.url ?? "";
    let schedule;
    try {
      ({ document: schedule } = await readDocument(context, {
        source: SCHEDULE13_SOURCE,
        key: url,
        file: archiveFile(
          company.cik,
          filing.accession,
          filing.primaryDocument ?? "",
        ),
        refresh: false,
        fetchOnce: true,
        fetch: () => company.sec(url),
        parse: parseSchedule13,
        what: `the ${filing.form} ${filing.accession}`,
        retry,
      }));
    } catch (error) {
      if (!(error instanceof ResearchError)) throw error;
      errors.push(error.message);
      continue;
    }
    const { issuerCik, cusips, classTitle, issuerName } = schedule.data;
    if (Number(issuerCik) !== company.cik || cusips.length === 0) continue;
    return {
      cusip: cusips[0],
      otherCusips: cusips.slice(1),
      classTitle,
      issuerName,
      filing: {
        form: filing.form,
        accession: filing.accession,
        filedOn: filing.filedOn,
      },
      files: [document.file, schedule.file],
      fetchFailures,
    };
  }
  throw new ResearchError(
    "cusip_not_found",
    `The CUSIP of ${company.ticker} is not known: ${
      chosen.length === 0
        ? "the SEC's recent filings about the company hold no Schedule 13G or 13D in XML"
        : `none of the newest ${String(chosen.length)} Schedule 13G or 13D filings about the company names it as the issuer with a CUSIP`
    }${errors.length === 0 ? "" : ` (${errors.join("; ")})`}. Look for the CUSIP in the company's own filings (filings, filing_document), then search INFOTABLE.tsv for it.`,
  );
}
