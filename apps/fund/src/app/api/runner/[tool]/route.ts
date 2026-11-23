import { getFundDb } from "#src/db/get-fund-db.ts";
import { reportLanguageFromEnv } from "#src/fund/journal/say-in.ts";
import {
  devLocalDbDir,
  marketProviderFor,
} from "#src/fund/market/market-provider-for.ts";
import { handleRunnerRequest } from "#src/fund/runner/handle-runner-request.ts";

// A tool can fetch market data first, such as the prices of the book when a
// meeting opens.
export const maxDuration = 300;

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
    language: reportLanguageFromEnv(process.env.FUND_REPORT_LANGUAGE),
  });
}
