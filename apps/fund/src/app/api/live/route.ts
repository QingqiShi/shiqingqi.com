import { DEV } from "esm-env";
import { json, requireReader } from "#src/auth/signed-in-route.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import {
  devLocalDbDir,
  marketProviderFor,
} from "#src/fund/market/market-provider-for.ts";
import { RUNNER_HEADERS } from "#src/fund/runner/runner-headers.ts";
import { loadLiveValuation } from "#src/fund/views/load-live-valuation.ts";

/** The current time. On a development server, the time in the `x-fund-clock` header when it is set, so that a dev check can play through a session's phases. */
function nowOf(request: Request): Date {
  const given = DEV ? request.headers.get(RUNNER_HEADERS.clock) : null;
  const at = given === null ? new Date() : new Date(given);
  return Number.isNaN(at.getTime()) ? new Date() : at;
}

/** The fund valued at the latest prices. An open Desk or Portfolio page shows this in place of the value at the closes. */
export async function GET(request: Request) {
  const userId = await requireReader(request);
  if (typeof userId !== "string") return userId;
  try {
    return json({
      live: await loadLiveValuation(getFundDb(), {
        provider: marketProviderFor(devLocalDbDir()),
        now: nowOf(request),
      }),
    });
  } catch (error) {
    console.error("The live valuation failed", error);
    return json({ error: "source_unavailable" }, 502);
  }
}
