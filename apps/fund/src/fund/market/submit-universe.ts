import type { z } from "zod";
import type { RUNNER_TOOL_INPUTS } from "../runner/runner-tool-inputs.ts";
import { fetchSpdrHoldings, SPDR_HOLDINGS_URL } from "./fetch-spdr-holdings.ts";

export type SubmitUniverseInput = z.input<
  typeof RUNNER_TOOL_INPUTS.submit_universe.input
>;

/**
 * For the runner, before it opens the day: fetches and reads SPY's daily
 * holdings file and gives it to the platform with `call`, or gives the
 * reason it could not. A failed download or read never throws; a failed
 * `call` does.
 */
export async function submitUniverse<T>(
  call: (tool: "submit_universe", input: SubmitUniverseInput) => Promise<T>,
  { fetch = globalThis.fetch }: { fetch?: typeof globalThis.fetch } = {},
): Promise<T> {
  let input: SubmitUniverseInput;
  try {
    input = {
      sourceUrl: SPDR_HOLDINGS_URL,
      holdings: await fetchSpdrHoldings(fetch),
    };
  } catch (error) {
    input = { failure: describe(error) };
  }
  return call("submit_universe", input);
}

function describe(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  return error.cause instanceof Error
    ? `${error.message} (${error.cause.message})`
    : error.message;
}
