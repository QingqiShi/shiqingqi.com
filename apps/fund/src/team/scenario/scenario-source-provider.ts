import { readFile } from "node:fs/promises";
import { spdrHoldingsUrl } from "#src/research/read-spdr-holdings.ts";
import { SECTOR_FUNDS } from "#src/research/sector-funds.ts";
import type { SourceProvider } from "#src/research/types.ts";
import type { Scenario } from "./load-scenario.ts";

const holdingsFunds = ["spy", ...SECTOR_FUNDS.map(({ fund }) => fund)];

/**
 * The research source with a scenario in it: the S&P 500 list and the
 * sectors are the scenario's own holdings files, never today's. Everything
 * else is the source's answer as it is.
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
        throw new Error(`This made-up past has no holdings of ${fund}`);
      }
      return new Uint8Array(await readFile(scenario.spdrHoldingsFiles[fund]));
    },
  };
}
