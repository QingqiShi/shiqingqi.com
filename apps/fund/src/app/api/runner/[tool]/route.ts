import { DEV } from "esm-env";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { fundBlobStore } from "#src/fund/blobs/fund-blob-store.ts";
import {
  devLocalDbDir,
  marketProviderFor,
} from "#src/fund/market/market-provider-for.ts";
import { handleRunnerRequest } from "#src/fund/runner/handle-runner-request.ts";
import { RUNNER_HEADERS } from "#src/fund/runner/runner-headers.ts";
import { reportLanguageFromEnv } from "#src/fund/trade-log/say-in.ts";

// A tool can fetch market data first, such as the prices a read tool reads
// or `refresh_data` fetches.
export const maxDuration = 300;

/** The clock a dev tool sets on a call, honoured only by a development server. */
function devClock(request: Request): (() => Date) | undefined {
  if (!DEV) return undefined;
  const given = request.headers.get(RUNNER_HEADERS.clock);
  if (given === null) return undefined;
  const at = new Date(given);
  return Number.isNaN(at.getTime()) ? undefined : () => at;
}

/** A tool call of the runner. `handleRunnerRequest` checks the bearer secret. */
export async function POST(
  request: Request,
  ctx: RouteContext<"/api/runner/[tool]">,
) {
  const { tool } = await ctx.params;
  return handleRunnerRequest(request, tool, {
    secret: process.env.FUND_RUNNER_SECRET || undefined,
    db: getFundDb,
    provider: () => marketProviderFor(devLocalDbDir()),
    blobs: fundBlobStore,
    language: reportLanguageFromEnv(process.env.FUND_REPORT_LANGUAGE),
    now: devClock(request),
  });
}
