import { isCronAuthorised } from "@tuja/server-auth/is-cron-authorised";
import { getFundDb } from "#src/db/get-fund-db.ts";
import {
  devLocalDbDir,
  marketProviderFor,
} from "#src/fund/market/market-provider-for.ts";
import { refreshMarketData } from "#src/fund/market/refresh-market-data.ts";

export const maxDuration = 300;

/**
 * Vercel Cron, hours after each close: stores the final closes of what the
 * book reads (`bookSymbols`): what the pages value the fund with, and the
 * stocks of the orders that are open or wait for a sign-off, whose last
 * close the order sheet shows. Its close of today replaces today's when
 * the two differ (`replacesToday`): a read just after the close may have
 * stored the last trade, which the official close replaces. A close of an
 * earlier day is never changed, so a second run, or a run on a day with no
 * new close, stores nothing.
 */
export async function GET(request: Request) {
  if (!isCronAuthorised(request, process.env.CRON_SECRET)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const db = getFundDb();
  const summary = await refreshMarketData(db, {
    now: new Date(),
    replacesToday: true,
    provider: marketProviderFor(devLocalDbDir()),
  });
  return Response.json(
    { ok: summary.failures.length === 0, ...summary },
    { status: summary.failures.length === 0 ? 200 : 502 },
  );
}
