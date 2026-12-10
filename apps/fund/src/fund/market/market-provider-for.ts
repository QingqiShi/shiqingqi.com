import { DEV } from "esm-env";
import { readScenarioMarker } from "#src/scenario/scenario-marker.ts";
import { scenarioMarketProvider } from "./scenario-market-provider.ts";
import type { MarketProvider } from "./types.ts";
import { yahooMarketProvider } from "./yahoo-market-provider.ts";

let yahoo: MarketProvider | undefined;

/**
 * The market data source. Pass `localDbDir` only for the local database of
 * `pnpm dev`. When that database is a scenario's, the scenario's bars and
 * quotes replace the source's for its symbols. Without `localDbDir`, the
 * source is Yahoo, the same instance for every request, so that requests
 * share what `livePricesOf` fetched.
 */
export function marketProviderFor(localDbDir: string | undefined) {
  yahoo ??= yahooMarketProvider();
  const real = yahoo;
  if (localDbDir === undefined) return real;
  const marker = readScenarioMarker(localDbDir);
  return marker === null
    ? real
    : scenarioMarketProvider(real, marker.prices, marker.quotes);
}

/**
 * The folder of the local database when this server is `next dev` running
 * on that database, as `pnpm dev` names it in `FUND_LOCAL_DB_DIR`;
 * undefined otherwise, so that a deployment never reads a scenario.
 */
export function devLocalDbDir(): string | undefined {
  return DEV ? process.env.FUND_LOCAL_DB_DIR || undefined : undefined;
}
