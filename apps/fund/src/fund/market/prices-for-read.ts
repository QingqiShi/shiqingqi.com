import type { FundDb } from "#src/db/types.ts";
import { PlatformError } from "../platform-error.ts";
import type { DataFailure } from "./data-failure.ts";
import {
  ensurePrices,
  type Coverage,
  type PriceWant,
} from "./ensure-prices.ts";
import type { MarketProvider } from "./types.ts";

export interface ReadCoverage {
  /** By symbol: the dates the source was asked for. A date in it with no bar had no session. */
  coverage: Record<string, Coverage>;
  /** Only when a fetch failed: the data of these symbols may be stale or missing. */
  fetchFailures?: DataFailure[];
}

/**
 * Fetches what a read needs and is not stored, before the read. When the
 * source fails for a symbol of which nothing is stored, it refuses: an
 * empty answer would look like a symbol with no data.
 */
export async function pricesForRead(
  db: FundDb,
  {
    provider,
    now,
    wants,
  }: { provider: MarketProvider; now: Date; wants: readonly PriceWant[] },
): Promise<ReadCoverage> {
  const { coverage, failures } = await ensurePrices(db, {
    provider,
    now,
    wants,
  });
  const missing = failures.filter((failure) => !coverage.has(failure.symbol));
  if (missing.length > 0) {
    const names = missing.map((failure) => failure.symbol).join(", ");
    throw new PlatformError(
      502,
      "source_unavailable",
      `The market data source did not answer for ${names} (${missing.map((failure) => failure.error).join("; ")}), and nothing of ${names} is stored yet. Try again in a moment, or leave ${names} out to read the others.`,
    );
  }
  return {
    coverage: Object.fromEntries(coverage),
    ...(failures.length === 0 ? {} : { fetchFailures: failures }),
  };
}
