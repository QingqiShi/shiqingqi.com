import {
  parseCompanyFacts,
  type FactConcept,
  type FactPoint,
} from "./parse-company-facts.ts";
import { readDocument } from "./read-document.ts";
import { readSecCompany } from "./read-sec-company.ts";
import { ResearchError } from "./research-error.ts";
import { researchFile } from "./research-file.ts";
import type { SourceFailure } from "./source-failure.ts";
import type { ResearchContext } from "./types.ts";

const FACTS_SOURCE = "sec_company_facts";
const DEFAULT_TAXONOMY = "us-gaap";

const NOTE =
  "The numbers the company tagged in its filings (XBRL), as the SEC collects them, by concept and unit. Names and units differ from company to company, and a company can stop using a concept: compare newestEnd before you pick one. Each period appears once for each filing that reported it; frame marks the value the SEC assigns to a calendar period. count is the number of points of a unit of any date, and points holds only those that end on or after since. start is null for a value at one date, such as a balance. newestFacts tells how recent the numbers are: results announced in an 8-K press release appear here only when the 10-Q or 10-K that holds them is filed, so check the list of filings for anything newer. newestFacts is null when the company reports no us-gaap facts (it may report under IFRS): list the concepts to see what it reports.";

interface UnitSummary {
  unit: string;
  /** The number of points of this unit, of any date. */
  count: number;
  newestEnd: string | null;
  newestFiled: string | null;
}

export interface FinancialFactsRead {
  company: { name: string; cik: string; ticker: string };
  source: string;
  fetchedAt: string;
  /** The raw files: the SEC's list of tickers and the company facts. */
  files: string[];
  note: string;
  /** The newest filing date over all us-gaap points, its form, and the newest period end it reported; null when the company has no us-gaap facts. */
  newestFacts: {
    filed: string;
    form: string | null;
    accession: string | null;
    periodEnd: string;
  } | null;
  search?: string;
  /** Without `concepts`: every concept, or those that match `search`. */
  concepts?: {
    taxonomy: string;
    concept: string;
    label: string | null;
    units: UnitSummary[];
  }[];
  since?: string;
  /** With `concepts`: the points of each, by unit, with `end` on or after `since`. */
  facts?: {
    taxonomy: string;
    concept: string;
    label: string | null;
    description: string | null;
    units: (UnitSummary & { points: FactPoint[] })[];
  }[];
  fetchFailures?: SourceFailure[];
}

function summary(unit: string, points: readonly FactPoint[]): UnitSummary {
  let newestEnd: string | null = null;
  let newestFiled: string | null = null;
  for (const point of points) {
    if (newestEnd === null || point.end > newestEnd) newestEnd = point.end;
    if (newestFiled === null || point.filed > newestFiled) {
      newestFiled = point.filed;
    }
  }
  return { unit, count: points.length, newestEnd, newestFiled };
}

function newestFacts(concepts: readonly FactConcept[]) {
  let newest: FactPoint | null = null;
  let periodEnd = "";
  for (const concept of concepts) {
    if (concept.taxonomy !== DEFAULT_TAXONOMY) continue;
    for (const points of Object.values(concept.units)) {
      for (const point of points) {
        if (newest === null || point.filed > newest.filed) {
          newest = point;
          periodEnd = point.end;
        } else if (point.filed === newest.filed && point.end > periodEnd) {
          periodEnd = point.end;
        }
      }
    }
  }
  return newest === null
    ? null
    : {
        filed: newest.filed,
        form: newest.form,
        accession: newest.accn,
        periodEnd,
      };
}

function findConcept(
  concepts: readonly FactConcept[],
  name: string,
): FactConcept | undefined {
  const [taxonomy, concept] = name.includes(":")
    ? name.split(":", 2)
    : [DEFAULT_TAXONOMY, name];
  const exact = concepts.find(
    (item) => item.taxonomy === taxonomy && item.concept === concept,
  );
  if (exact) return exact;
  const loose = concepts.filter(
    (item) =>
      item.taxonomy.toLowerCase() === taxonomy.toLowerCase() &&
      item.concept.toLowerCase() === concept.toLowerCase(),
  );
  return loose.length === 1 ? loose[0] : undefined;
}

/**
 * The structured financial numbers of a company, from the SEC's company
 * facts answer. It is fetched when `fetchDue` says so or `refresh` is set.
 * Without `concepts` it returns the list of concepts, filtered by `search`;
 * with `concepts` it returns their points since `since`.
 */
export async function readFinancialFacts(
  context: ResearchContext,
  {
    symbol,
    concepts: wanted,
    search,
    since,
    refresh,
  }: {
    symbol: string;
    concepts?: readonly string[];
    search?: string;
    since: string;
    refresh: boolean;
  },
): Promise<FinancialFactsRead> {
  const company = await readSecCompany(context, symbol);
  const url = `https://data.sec.gov/api/xbrl/companyfacts/CIK${company.cik10}.json`;
  const { document, fetchFailures } = await readDocument(context, {
    source: FACTS_SOURCE,
    key: company.cik10,
    file: researchFile(["sec", "companyfacts"], `CIK${company.cik10}.json`),
    policy: refresh ? "always" : "daily",
    fetch: () => company.sec(url),
    parse: parseCompanyFacts,
    what: `the financial facts of ${company.ticker}`,
    retry: `call get_financial_facts with symbol "${company.ticker}" and refresh: true`,
  });
  const { concepts } = document.data;
  const failures = [...company.fetchFailures, ...fetchFailures];
  const head = {
    company: {
      name: document.data.entityName ?? company.title,
      cik: company.cik10,
      ticker: company.ticker,
    },
    source: document.source,
    fetchedAt: document.fetchedAt,
    files: [company.tickersFile, document.file],
    note: NOTE,
    newestFacts: newestFacts(concepts),
    ...(failures.length === 0 ? {} : { fetchFailures: failures }),
  };
  if (!wanted) {
    const needle = search?.trim().toLowerCase();
    return {
      ...head,
      ...(search === undefined ? {} : { search }),
      concepts: concepts
        .filter(
          (concept) =>
            needle === undefined ||
            concept.concept.toLowerCase().includes(needle) ||
            (concept.label?.toLowerCase().includes(needle) ?? false),
        )
        .map(({ taxonomy, concept, label, units }) => ({
          taxonomy,
          concept,
          label,
          units: Object.entries(units).map(([unit, points]) =>
            summary(unit, points),
          ),
        })),
    };
  }
  const found = wanted.map((name) => ({
    name,
    concept: findConcept(concepts, name.trim()),
  }));
  const unknown = found
    .filter((item) => !item.concept)
    .map((item) => item.name);
  if (unknown.length > 0) {
    throw new ResearchError(
      "unknown_concept",
      `${company.ticker} reports no concept ${unknown.join(", ")}. Concept names differ from company to company: call get_financial_facts with symbol "${company.ticker}" and no concepts (with search, such as "revenue") to list the concepts it reports, then ask for them as taxonomy:Concept, such as us-gaap:NetIncomeLoss.`,
    );
  }
  return {
    ...head,
    since,
    facts: found.flatMap(({ concept }) =>
      concept
        ? [
            {
              taxonomy: concept.taxonomy,
              concept: concept.concept,
              label: concept.label,
              description: concept.description,
              units: Object.entries(concept.units).map(([unit, points]) => ({
                ...summary(unit, points),
                points: points.filter((point) => point.end >= since),
              })),
            },
          ]
        : [],
    ),
  };
}
