import { readFile } from "node:fs/promises";
import { spdrHoldingsUrl } from "#src/research/read-spdr-holdings.ts";
import { SECTOR_FUNDS } from "#src/research/sector-funds.ts";
import type { SourceProvider } from "#src/research/types.ts";
import type { Scenario } from "./load-scenario.ts";

const holdingsFunds = ["spy", ...SECTOR_FUNDS.map(({ fund }) => fund)];

/**
 * The research source for a scenario. The S&P 500 list and the sector
 * holdings come from the scenario's own holdings files, never from today's.
 * Every other request goes to the real source.
 */
export function scenarioSourceProvider(
  real: SourceProvider,
  scenario: Scenario,
): SourceProvider {
  return {
    ...real,
    async getBytes(url) {
      const fund = holdingsFunds.find((name) => spdrHoldingsUrl(name) === url);
      if (fund === undefined) return real.getBytes(url);
      if (!Object.hasOwn(scenario.spdrHoldingsFiles, fund)) {
        throw new Error(`The scenario has no holdings file for ${fund}`);
      }
      return new Uint8Array(await readFile(scenario.spdrHoldingsFiles[fund]));
    },
  };
}
