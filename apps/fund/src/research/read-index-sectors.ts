import { readSpdrHoldings } from "./read-spdr-holdings.ts";
import { SECTOR_FUNDS } from "./sector-funds.ts";
import type { SourceFailure } from "./source-failure.ts";
import type { ResearchContext } from "./types.ts";

export interface IndexSectors {
  /** The GICS sector of each company that a Select Sector SPDR fund holds, by symbol. */
  sectors: Map<string, string>;
  files: string[];
  fetchFailures: SourceFailure[];
}

/**
 * The sectors of the S&P 500 companies, from the daily holdings of the
 * Select Sector SPDR funds. A fund whose file cannot be fetched and has no
 * stored copy leaves its companies with no sector, and says so.
 */
export async function readIndexSectors(
  context: ResearchContext,
  { refresh }: { refresh: boolean },
): Promise<IndexSectors> {
  const reads = await Promise.all(
    SECTOR_FUNDS.map(async ({ fund, sector }) => ({
      fund,
      sector,
      read: await readSpdrHoldings(context, { fund, refresh }),
    })),
  );
  const sectors = new Map<string, string>();
  const files: string[] = [];
  const fetchFailures: SourceFailure[] = [];
  for (const { fund, sector, read } of reads) {
    if (read.failed !== null) {
      fetchFailures.push({
        source: "ssga_sector_holdings",
        key: fund,
        error: read.failed,
        note:
          read.holdings === null
            ? `The source did not give the companies of the sector ${sector} now, and no copy is stored, so they show no sector. To try again, ask with refresh: true.`
            : `The source did not give the companies of the sector ${sector} now, so this answer uses the newest stored copy, which may be stale. To try again, ask with refresh: true.`,
      });
    }
    if (read.holdings === null) continue;
    files.push(read.file);
    for (const member of read.holdings.members) {
      sectors.set(member.symbol, sector);
    }
  }
  return { sectors, files, fetchFailures };
}
