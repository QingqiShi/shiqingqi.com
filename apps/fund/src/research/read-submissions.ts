import { parseSubmissions, type Submissions } from "./parse-submissions.ts";
import { readDocument } from "./read-document.ts";
import type { FetchPolicy, ReadDocument } from "./read-documents.ts";
import type { SecCompanyRead } from "./read-sec-company.ts";
import { researchFile } from "./research-file.ts";
import type { SourceFailure } from "./source-failure.ts";
import type { ResearchContext } from "./types.ts";

const SUBMISSIONS_SOURCE = "sec_submissions";

/** The SEC's submissions answer of `company`, fetched as `policy` says. */
export async function readSubmissions(
  { dir, now }: Pick<ResearchContext, "dir" | "now">,
  {
    company,
    policy,
    retry,
  }: {
    company: SecCompanyRead;
    policy: FetchPolicy;
    /** What an agent calls to try again. */
    retry: string;
  },
): Promise<{
  document: ReadDocument<Submissions>;
  fetchFailures: SourceFailure[];
}> {
  const url = `https://data.sec.gov/submissions/CIK${company.cik10}.json`;
  return readDocument(
    { dir, now },
    {
      source: SUBMISSIONS_SOURCE,
      key: company.cik10,
      file: researchFile(["sec", "submissions"], `CIK${company.cik10}.json`),
      policy,
      fetch: () => company.sec(url),
      parse: parseSubmissions,
      what: `the SEC filings of ${company.ticker}`,
      retry,
    },
  );
}
