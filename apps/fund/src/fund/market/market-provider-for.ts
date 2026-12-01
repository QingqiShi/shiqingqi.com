import { DEV } from "esm-env";
import { readScenarioMarker } from "#src/scenario/scenario-marker.ts";
import { scenarioMarketProvider } from "./scenario-market-provider.ts";
import type { MarketProvider } from "./types.ts";
import { yahooMarketProvider } from "./yahoo-market-provider.ts";

/**
 * The market data source. Give `localDbDir` only for the local database of
 * `pnpm dev`: when that database is a scenario's, the scenario's bars
 * replace the source's for its symbols. Without it, the source is Yahoo.
 */
export function marketProviderFor(localDbDir: string | undefined) {
  const real: MarketProvider = yahooMarketProvider();
  if (localDbDir === undefined) return real;
  const marker = readScenarioMarker(localDbDir);
  return marker === null ? real : scenarioMarketProvider(real, marker.prices);
}

/**
 * The local database's folder when this server is `next dev` on the local
 * database, which `pnpm dev` names in `FUND_LOCAL_DB_DIR`; else undefined,
 * so that a deployment never reads a scenario.
 */
export function devLocalDbDir(): string | undefined {
  return DEV ? process.env.FUND_LOCAL_DB_DIR || undefined : undefined;
}
