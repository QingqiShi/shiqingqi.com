import { isCronAuthorised } from "@tuja/server-auth/is-cron-authorised";
import { getFundDb } from "#src/db/get-fund-db.ts";
import {
  devLocalDbDir,
  marketProviderFor,
} from "#src/fund/market/market-provider-for.ts";
import { refreshMarketData } from "#src/fund/market/refresh-market-data.ts";

export const maxDuration = 300;

/**
 * Vercel Cron runs this some hours after each close. It stores the final
 * closes of the symbols that the book reads (`bookSymbols`): the stocks that
 * the pages value the fund with, and the stocks of orders that are open or
 * wait for a sign-off, whose last close the order sheet shows. It replaces
 * today's stored close when the two differ (`replacesToday`), because a read
 * just after the close may have stored the last trade, and the official
 * close replaces that. It never changes the close of an earlier day, so a
 * second run, or a run on a day with no new close, stores nothing.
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
