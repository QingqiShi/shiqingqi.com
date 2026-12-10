import { readIndexSectors } from "./read-index-sectors.ts";
import { readSpdrHoldings } from "./read-spdr-holdings.ts";
import { ResearchError } from "./research-error.ts";
import { SECTOR_FUNDS } from "./sector-funds.ts";
import { sourceFailure, type SourceFailure } from "./source-failure.ts";
import type { ResearchContext } from "./types.ts";

const SOURCE = "ssga_spdr_holdings";

const NOTE =
  "The list is the daily holdings of the SPDR S&P 500 ETF (SPY) on asOf. sector is the stock's GICS sector: that of the Select Sector SPDR fund that holds it, null when none of them does. symbol is in Yahoo's form, such as BRK-B.";

export interface IndexMember {
  symbol: string;
  name: string;
  sector: string | null;
}

export interface IndexMembers {
  /** The date of the SPY holdings, `YYYY-MM-DD`. */
  asOf: string;
  source: string;
  /** The raw files the answer uses, relative to the research folder. */
  files: string[];
  note: string;
  members: IndexMember[];
  fetchFailures?: SourceFailure[];
}

/**
 * The S&P 500 companies, taken from the holdings of the SPDR S&P 500 ETF
 * (SPY), each with its sector. Only the companies of `sector` when it is
 * given.
 */
export async function readIndexMembers(
  context: ResearchContext,
  { sector }: { sector?: string } = {},
): Promise<IndexMembers> {
  const wantedSector = sector?.trim().toLowerCase();
  if (
    wantedSector !== undefined &&
    !SECTOR_FUNDS.some((fund) => fund.sector.toLowerCase() === wantedSector)
  ) {
    throw new ResearchError(
      "unknown_sector",
      `There is no sector ${sector ?? ""}. The sectors are: ${SECTOR_FUNDS.map((fund) => fund.sector).join(", ")}.`,
    );
  }
  const [read, indexSectors] = await Promise.all([
    readSpdrHoldings(context, { fund: "spy" }),
    readIndexSectors(context),
  ]);
  if (read.holdings === null) {
    throw new ResearchError(
      "source_unavailable",
      `The list of the S&P 500 companies could not be fetched (${read.failed}), and no copy is stored. Try again in a moment.`,
    );
  }
  const fetchFailures = [
    ...(read.failed === null
      ? []
      : [
          sourceFailure(
            { source: "ssga_spy_holdings", key: "spy" },
            read.failed,
            {
              what: "the list of the S&P 500 companies",
              retry: "call get_index_members again",
            },
          ),
        ]),
    ...indexSectors.fetchFailures,
  ];
  return {
    asOf: read.holdings.asOf,
    source: SOURCE,
    files: [read.file, ...indexSectors.files],
    note: NOTE,
    members: read.holdings.members
      .map(({ symbol, name }) => ({
        symbol,
        name,
        sector: indexSectors.sectors.get(symbol) ?? null,
      }))
      .filter(
        (member) =>
          wantedSector === undefined ||
          member.sector?.toLowerCase() === wantedSector,
      ),
    ...(fetchFailures.length === 0 ? {} : { fetchFailures }),
  };
}
