import { readCliOptions } from "@tuja/dev-tools/read-cli-options";
import { LOCAL_DB_DIR } from "#src/db/dev/local-db-dir.ts";
import { openLocalDb } from "#src/db/dev/open-local-db.ts";
import { marketProviderFor } from "../market-provider-for.ts";
import { refreshMarketData } from "../refresh-market-data.ts";

/**
 * Fetches now, from Yahoo Finance (or the scenario of the local database)
 * into the local database of `pnpm dev`,
 * the bars, dividends and splits that the book reads: the stocks it holds
 * or has held, the stocks of its proposed and open orders, the benchmark,
 * and GBPUSD until the deposit is booked. `--symbols A,B` fetches those
 * instead.
 */
async function main() {
  const values = readCliOptions({ symbols: { type: "string" } });
  const { db, close } = await openLocalDb({
    cli: "fund:refresh",
    maxConnections: 5,
  });
  try {
    const started = performance.now();
    const summary = await refreshMarketData(db, {
      now: new Date(),
      provider: marketProviderFor(LOCAL_DB_DIR),
      symbols: values.symbols
        ?.split(",")
        .map((symbol) => symbol.trim())
        .filter(Boolean),
    });
    const seconds = (performance.now() - started) / 1000;
    console.log(
      `Added ${String(summary.barsAdded)} bars, ${String(summary.dividendsAdded)} dividends and ${String(summary.splitsAdded)} splits in ${seconds.toFixed(1)} s.`,
    );
    for (const { symbol, failed, error } of summary.failures) {
      console.log(`Failed: ${symbol} (${failed}): ${error}`);
    }
    if (summary.failures.length > 0) process.exitCode = 1;
  } finally {
    await close();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
