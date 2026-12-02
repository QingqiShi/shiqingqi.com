import { isCronAuthorised } from "@tuja/server-auth/is-cron-authorised";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { loadLedger } from "#src/fund/ledger/load-ledger.ts";
import { valuedSymbols } from "#src/fund/ledger/valued-symbols.ts";
import {
  devLocalDbDir,
  marketProviderFor,
} from "#src/fund/market/market-provider-for.ts";
import { refreshMarketData } from "#src/fund/market/refresh-market-data.ts";

export const maxDuration = 300;

/**
 * Vercel Cron, after each close: stores the latest closes of what the
 * pages value the fund with. Rows are only ever added, so a second run, or
 * a run on a day with no new close, stores nothing.
 */
export async function GET(request: Request) {
  if (!isCronAuthorised(request, process.env.CRON_SECRET)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const db = getFundDb();
  const summary = await refreshMarketData(db, {
    now: new Date(),
    provider: marketProviderFor(devLocalDbDir()),
    symbols: valuedSymbols(await loadLedger(db)),
  });
  return Response.json(
    { ok: summary.failures.length === 0, ...summary },
    { status: summary.failures.length === 0 ? 200 : 502 },
  );
}
