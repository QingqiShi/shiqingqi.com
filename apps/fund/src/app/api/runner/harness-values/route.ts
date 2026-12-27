import { readHarnessValues } from "@tuja/agent-harness/read-harness-values";
import { constantTimeEqual } from "@tuja/server-auth/constant-time-equal";
import { HARNESS_IDS } from "#src/fund/runner/harness-ids.ts";

/** The portfolio manager's words and choices, which a runner process reads once, at its start. */
export async function GET(request: Request) {
  const secret = process.env.FUND_RUNNER_SECRET;
  if (!secret) return new Response("not configured", { status: 503 });
  const authorization = request.headers.get("Authorization") ?? "";
  if (!constantTimeEqual(authorization, `Bearer ${secret}`)) {
    return new Response("unauthorized", { status: 401 });
  }
  return Response.json(
    { values: await readHarnessValues(HARNESS_IDS.portfolioManager) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
