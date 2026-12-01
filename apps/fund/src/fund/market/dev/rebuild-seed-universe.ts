import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fetchSpdrHoldings } from "../fetch-spdr-holdings.ts";
import { mapLimited } from "../map-limited.ts";
import { UNIVERSE, type UniverseEntry } from "../universe.ts";
import { yahooMarketProvider } from "../yahoo-market-provider.ts";

const OUTPUT = resolve(import.meta.dirname, "../universe.json");

/**
 * Writes the members of SPY's latest daily holdings file to
 * `universe.json`, the starting list of a database with no accepted update.
 * A symbol already in the file keeps its name, sector and industry; a new
 * one gets the holdings file's name and Yahoo's sector and industry.
 * Run it with `pnpm fund:seed-universe`.
 */
async function main() {
  const holdings = await fetchSpdrHoldings();
  const known = new Map(UNIVERSE.map((entry) => [entry.symbol, entry]));
  const provider = yahooMarketProvider();
  const entries = await mapLimited(
    holdings.members,
    4,
    async (member): Promise<UniverseEntry> => {
      const stored = known.get(member.symbol);
      if (stored) return stored;
      const profile = await provider.profile(member.symbol).catch(() => null);
      return {
        symbol: member.symbol,
        name: member.name,
        sector: profile?.sector ?? null,
        industry: profile?.industry ?? null,
      };
    },
  );
  entries.sort((a, b) => a.symbol.localeCompare(b.symbol));
  await writeFile(OUTPUT, `${JSON.stringify(entries, null, 2)}\n`);

  const inFile = new Set(entries.map((entry) => entry.symbol));
  const added = entries.filter((entry) => !known.has(entry.symbol));
  const removed = UNIVERSE.filter((entry) => !inFile.has(entry.symbol));
  console.log(
    `${holdings.fundName}, holdings of ${holdings.asOf}: ${String(entries.length)} stocks.`,
  );
  console.log(
    `Added: ${added.map((entry) => entry.symbol).join(", ") || "none"}`,
  );
  console.log(
    `Removed: ${removed.map((entry) => entry.symbol).join(", ") || "none"}`,
  );
  const noSector = added.filter((entry) => entry.sector === null);
  if (noSector.length > 0) {
    console.log(
      `No sector from Yahoo: ${noSector.map((entry) => entry.symbol).join(", ")}`,
    );
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
