import { parseEffr, type EffrRow } from "./parse-effr.ts";
import { readDocument } from "./read-document.ts";
import { researchFile } from "./research-file.ts";
import type { SourceFailure } from "./source-failure.ts";
import type { ResearchContext } from "./types.ts";

const EFFR_SOURCE = "ny_fed_effr";

const NOTE =
  "The effective federal funds rate as the New York Fed publishes it, newest first. Rates and percentiles are percentages; targetRateFrom and targetRateTo are the target range; volumeInBillions is in billions of US dollars.";

export interface FedFundsRateRead {
  note: string;
  source: string;
  url: string;
  file: string;
  fetchedAt: string;
  rows: EffrRow[];
  fetchFailures?: SourceFailure[];
}

/** The last `last` published days of the effective federal funds rate, fetched when `fetchDue` or `refresh` allows. */
export async function readFedFundsRate(
  { dir, provider, now }: ResearchContext,
  { last, refresh }: { last: number; refresh: boolean },
): Promise<FedFundsRateRead> {
  const url = `https://markets.newyorkfed.org/api/rates/unsecured/effr/last/${String(last)}.json`;
  const { document, fetchFailures } = await readDocument(
    { dir, now },
    {
      source: EFFR_SOURCE,
      key: String(last),
      file: researchFile(["ny-fed"], `effr-last-${String(last)}.json`),
      policy: refresh ? "always" : "daily",
      fetch: () => provider.get(url),
      parse: parseEffr,
      what: `the effective federal funds rate of the last ${String(last)} days`,
      retry: `ask for fed_funds_rate with last ${String(last)} and refresh: true`,
    },
  );
  return {
    note: NOTE,
    source: document.source,
    url,
    file: document.file,
    fetchedAt: document.fetchedAt,
    rows: document.data,
    ...(fetchFailures.length === 0 ? {} : { fetchFailures }),
  };
}
