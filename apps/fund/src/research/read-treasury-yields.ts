import { newYorkDay } from "./fetch-due.ts";
import { parseTreasuryYields } from "./parse-treasury-yields.ts";
import { readDocuments } from "./read-documents.ts";
import { researchFile } from "./research-file.ts";
import type { SourceFailure } from "./source-failure.ts";
import type { DocumentRef, ResearchContext } from "./types.ts";

const TREASURY_SOURCE = "treasury_yield_curve";

const NOTE =
  "The US Treasury's daily par yield curve rates, in percent, one row for each business day the file has. fields maps each name of a row to the field of the Treasury file (BC_10YEAR is the 10-year rate). A null is a maturity the file marks as having no rate that day.";

export interface TreasuryYieldsRead {
  note: string;
  fields: Record<string, string>;
  /** One for each month file, keyed by its `YYYY-MM`. */
  documents: DocumentRef[];
  /** Oldest first. */
  rows: ({ date: string } & Record<string, number | string | null>)[];
  fetchFailures?: SourceFailure[];
}

function monthUrl(month: string): string {
  return `https://home.treasury.gov/resource-center/data-chart-center/interest-rates/pages/xml?data=daily_treasury_yield_curve&field_tdr_date_value_month=${month.replace("-", "")}`;
}

function monthBefore(month: string): string {
  const [year, number] = month.split("-").map(Number);
  return number === 1
    ? `${String(year - 1)}-12`
    : `${String(year)}-${String(number - 1).padStart(2, "0")}`;
}

/**
 * The daily par yield curve of `month` (`YYYY-MM`), or of the current month
 * in New York and the one before it, since the current file can be empty in
 * the first days of a month. Each month file is one document, fetched when
 * `fetchDue` or `refresh` allows.
 */
export async function readTreasuryYields(
  { dir, provider, now }: ResearchContext,
  { month, refresh }: { month?: string; refresh: boolean },
): Promise<TreasuryYieldsRead> {
  const current = newYorkDay(now).slice(0, 7);
  const months = month ? [month] : [monthBefore(current), current];
  const { documents, fetchFailures } = await readDocuments(
    { dir, now },
    {
      source: TREASURY_SOURCE,
      keys: months,
      file: (key) => researchFile(["treasury", "yield-curve"], `${key}.xml`),
      policy: refresh ? "always" : "daily",
      fetch: (key) => provider.get(monthUrl(key)),
      parse: parseTreasuryYields,
      what: (key) => `the Treasury yield curve of ${key}`,
      retry: (key) =>
        `ask for treasury_yields with month "${key}" and refresh: true`,
    },
  );
  const read = [...documents.values()];
  return {
    note: NOTE,
    fields: Object.fromEntries(
      read.flatMap((document) => Object.entries(document.data.fields)),
    ),
    documents: read.map(({ source, key, file, fetchedAt }) => ({
      source,
      key,
      file,
      fetchedAt,
    })),
    rows: read
      .flatMap((document) => document.data.rows)
      .sort((a, b) => a.date.localeCompare(b.date)),
    ...(fetchFailures.length === 0 ? {} : { fetchFailures }),
  };
}
