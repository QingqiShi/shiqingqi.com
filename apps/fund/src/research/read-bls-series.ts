import { BLS_SERIES, BLS_URL } from "./bls-series.ts";
import { parseBls, type BlsPoint } from "./parse-bls.ts";
import { readDocument } from "./read-document.ts";
import { researchFile } from "./research-file.ts";
import type { SourceFailure } from "./source-failure.ts";
import type { ResearchContext } from "./types.ts";

const BLS_SOURCE = "bls";
const SERIES_IDS = BLS_SERIES.map((series) => series.id);
const KEY = SERIES_IDS.join("_");

export interface BlsSeriesRead {
  source: string;
  file: string;
  fetchedAt: string;
  series: {
    id: string;
    description: string;
    /** Newest first, as the source gives them. */
    points: BlsPoint[];
  }[];
  /** What the source said besides the data. */
  messages?: string[];
  fetchFailures?: SourceFailure[];
}

/**
 * Inflation and employment series of the US Bureau of Labor Statistics,
 * all from one request, which `fetchDue` or `refresh` allows. The keyless
 * interface answers only a few such requests a day.
 */
export async function readBlsSeries(
  { dir, provider, now }: ResearchContext,
  { refresh }: { refresh: boolean },
): Promise<BlsSeriesRead> {
  const { document, fetchFailures } = await readDocument(
    { dir, now },
    {
      source: BLS_SOURCE,
      key: KEY,
      file: researchFile(["bls"], `${KEY}.json`),
      policy: refresh ? "always" : "daily",
      fetch: () => provider.postJson(BLS_URL, { seriesid: SERIES_IDS }),
      parse: parseBls,
      what: "the BLS series",
      retry:
        "ask for inflation_and_jobs with refresh: true later; the source allows only a few requests a day",
    },
  );
  const { messages, series } = document.data;
  return {
    source: document.source,
    file: document.file,
    fetchedAt: document.fetchedAt,
    series: BLS_SERIES.map(({ id, description }) => ({
      id,
      description,
      points: series.get(id) ?? [],
    })),
    ...(messages.length === 0 ? {} : { messages }),
    ...(fetchFailures.length === 0 ? {} : { fetchFailures }),
  };
}
