import { readCliOptions } from "@tuja/dev-tools/read-cli-options";
import { benchmarkQuote } from "#src/fund/market/benchmark-quote.ts";
import { marketProviderFor } from "#src/fund/market/market-provider-for.ts";
import { putStartingDeposit } from "#src/fund/testing/put-starting-deposit.ts";
import { LOCAL_DB_DIR } from "./local-db-dir.ts";
import { openLocalDb } from "./open-local-db.ts";

const USAGE =
  "Usage: tsx src/db/dev/local-deposit-cli.ts --date <YYYY-MM-DD> --usd <amount> [--gbp <amount> --rate <USD for one GBP>]";

function positive(name: string, value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) {
    throw new Error(`--${name} takes a number above 0, not ${value}. ${USAGE}`);
  }
  return number;
}

/**
 * For the dev tools that play made-up days. Puts a starting deposit into the
 * local fund of `pnpm dev`, before its first session, the way the user
 * puts one into a real fund by hand. The deposit also buys the benchmark's
 * shares at the source's close before the deposit's date (`benchmarkQuote`;
 * the scenario's own close when the local fund plays a scenario). It works
 * on the local database only, and leaves a fund alone when it already has a
 * deposit.
 */
async function main() {
  const values = readCliOptions({
    date: { type: "string" },
    usd: { type: "string" },
    gbp: { type: "string" },
    rate: { type: "string" },
  });
  const amountUsd = positive("usd", values.usd);
  const gbpAmount = positive("gbp", values.gbp);
  const gbpUsd = positive("rate", values.rate);
  if (
    values.date === undefined ||
    !/^\d{4}-\d{2}-\d{2}$/.test(values.date) ||
    amountUsd === undefined ||
    (gbpAmount === undefined) !== (gbpUsd === undefined)
  ) {
    throw new Error(USAGE);
  }
  const { db, close } = await openLocalDb({
    cli: "local-deposit-cli",
    maxConnections: 1,
  });
  try {
    const { deposit, put } = await putStartingDeposit(db, {
      date: values.date,
      amountUsd,
      gbpAmount,
      gbpUsd,
      benchmark: await benchmarkQuote(marketProviderFor(LOCAL_DB_DIR), {
        date: values.date,
        now: new Date(),
      }),
    });
    const what = `USD ${String(deposit.amountUsd)} on ${deposit.date}`;
    console.log(
      put
        ? `Put a starting deposit of ${what} into the local fund.`
        : `The local fund has a starting deposit already (${what}): left as it is.`,
    );
  } finally {
    await close();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
