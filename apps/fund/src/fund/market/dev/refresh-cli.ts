import { readCliOptions } from "@tuja/dev-tools/read-cli-options";
import { LOCAL_DB_DIR } from "#src/db/dev/local-db-dir.ts";
import { openLocalDb } from "#src/db/dev/open-local-db.ts";
import { marketProviderFor } from "../market-provider-for.ts";
import { refreshMarketData } from "../refresh-market-data.ts";

/**
 * The daily price job for the local database of `pnpm dev`. It fetches the
 * bars, dividends and splits that the book reads, from Yahoo Finance or
 * from the scenario of the local database: the stocks the fund holds or has
 * held, the spin-off stocks, and the benchmark. `--symbols A,B` fetches
 * only those symbols. Like the deployed job, it lets today's close replace
 * the stored close of today. `--now <ISO instant>` runs it as at that time.
 */
async function main() {
  const values = readCliOptions({
    symbols: { type: "string" },
    now: { type: "string" },
  });
  const { db, close } = await openLocalDb({
    cli: "fund:refresh",
    maxConnections: 5,
  });
  try {
    const started = performance.now();
    const summary = await refreshMarketData(db, {
      now: values.now === undefined ? new Date() : new Date(values.now),
      replacesToday: true,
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
