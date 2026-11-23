import { z } from "zod";
import { submitUniverse } from "#src/fund/market/submit-universe.ts";
import type { PlatformAnswer } from "./platform-client.ts";

export const UNIVERSE_FETCH_MS = 30_000;

const answerSchema = z.object({
  outcome: z.string(),
  reason: z.string().nullable(),
  asOfInForce: z.string().nullable(),
  added: z.array(z.string()),
  removed: z.array(z.string()),
});

interface UniverseCaller {
  call: (
    tool: "submit_universe",
    input: unknown,
    seatId: string,
  ) => Promise<PlatformAnswer>;
}

/**
 * Before the open: fetches SPY's holdings file and gives it to the
 * platform, which updates the S&P 500 list when the file is good and
 * newer. A slow or failed download only gives the platform the reason.
 * The day never stops for the list: when the platform cannot take it, the
 * runner gives the platform that as the reason, logs it, and goes on with
 * the list in force.
 */
export async function updateUniverse(
  platform: UniverseCaller,
  seatId: string,
  log: (line: string) => void,
  { fetch = globalThis.fetch }: { fetch?: typeof globalThis.fetch } = {},
): Promise<void> {
  const answer = await submitUniverse(
    (tool, input) => platform.call(tool, input, seatId),
    {
      fetch: (url, init) =>
        fetch(url, {
          ...init,
          signal: AbortSignal.timeout(UNIVERSE_FETCH_MS),
        }),
    },
  );
  if (!answer.ok) {
    log(
      `The S&P 500 list was not updated: the platform answered ${String(answer.status)} ${JSON.stringify(answer.body).slice(0, 300)}.`,
    );
    const told = await platform.call(
      "submit_universe",
      {
        failure: `the platform could not take the list (it answered ${String(answer.status)})`,
      },
      seatId,
    );
    if (!told.ok) {
      log(
        `The platform did not record that either: it answered ${String(told.status)}. The site shows no warning for this.`,
      );
    }
    return;
  }
  const { outcome, reason, asOfInForce, added, removed } = answerSchema.parse(
    answer.body,
  );
  log(
    `The S&P 500 list: ${outcome}${reason === null ? "" : ` (${reason})`}; in force: ${asOfInForce ?? "the starting list"}; added ${String(added.length)}, removed ${String(removed.length)}.`,
  );
}
