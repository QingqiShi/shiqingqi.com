import { DEV } from "esm-env";
import { readSampleMarker } from "#src/sample/sample-marker.ts";
import { sampleMarketProvider } from "#src/sample/sample-market-provider.ts";
import { readScenarioMarker } from "#src/scenario/scenario-marker.ts";
import { scenarioMarketProvider } from "./scenario-market-provider.ts";
import type { MarketProvider } from "./types.ts";
import { yahooMarketProvider } from "./yahoo-market-provider.ts";

let yahoo: MarketProvider | undefined;
let sample: { lastSession: string; provider: MarketProvider } | undefined;

/**
 * The market data source. Pass `localDbDir` only for the local database of
 * `pnpm dev`. When that database is a scenario's, the scenario's bars and
 * quotes replace the source's for its symbols. When it is the sample fund's,
 * the invented companies get invented prices. Without `localDbDir`, the
 * source is Yahoo, the same instance for every request, so that requests
 * share what `livePricesOf` fetched.
 */
export function marketProviderFor(localDbDir: string | undefined) {
  yahoo ??= yahooMarketProvider();
  const real = yahoo;
  if (localDbDir === undefined) return real;
  const marker = readScenarioMarker(localDbDir);
  if (marker !== null) {
    return scenarioMarketProvider(real, marker.prices, marker.quotes);
  }
  const lastSession = readSampleMarker(localDbDir)?.lastSession;
  if (lastSession === undefined) return real;
  if (sample?.lastSession !== lastSession) {
    sample = { lastSession, provider: sampleMarketProvider(real, lastSession) };
  }
  return sample.provider;
}

/**
 * The folder of the local database when this server is `next dev` running
 * on that database, as `pnpm dev` names it in `FUND_LOCAL_DB_DIR`;
 * undefined otherwise, so that a deployment never reads a scenario.
 */
export function devLocalDbDir(): string | undefined {
  return DEV ? process.env.FUND_LOCAL_DB_DIR || undefined : undefined;
}
