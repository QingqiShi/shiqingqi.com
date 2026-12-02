import type { SpdrHoldings } from "./parse-spdr-holdings.ts";
import { readSpdrHoldings } from "./read-spdr-holdings.ts";
import { ResearchError } from "./research-error.ts";
import { sourceFailure, type SourceFailure } from "./source-failure.ts";
import type { ResearchContext } from "./types.ts";

export interface IndexMembers {
  holdings: SpdrHoldings;
  file: string;
  fetchedAt: string;
  fetchFailure?: SourceFailure;
}

/** The companies of the S&P 500, as the holdings of the SPDR S&P 500 ETF (SPY). */
export async function readIndexMembers(
  context: ResearchContext,
  { refresh }: { refresh: boolean },
): Promise<IndexMembers> {
  const read = await readSpdrHoldings(context, { fund: "spy", refresh });
  if (read.holdings === null) {
    throw new ResearchError(
      "source_unavailable",
      `The list of the S&P 500 companies could not be fetched (${read.failed}), and no copy is stored. Name the symbols you want, or try again in a moment.`,
    );
  }
  return {
    holdings: read.holdings,
    file: read.file,
    fetchedAt: read.fetchedAt,
    ...(read.failed === null
      ? {}
      : {
          fetchFailure: sourceFailure(
            { source: "ssga_spy_holdings", key: "spy" },
            read.failed,
            {
              what: "the list of the S&P 500 companies",
              retry: "ask with refresh: true",
            },
          ),
        }),
  };
}
