import { z } from "zod";
import { NO_EDITS } from "./edited-text.ts";
import type { HarnessEdits } from "./types.ts";

const KEEP_MS = 30_000;
/** Long enough for an Agents app and a database that both have to wake up. */
const LIMIT_MS = 8_000;

/** The body of an answer that holds the edits of one agent. */
export const harnessEditsAnswer = z.object({
  edits: z.record(z.string(), z.string()),
});

const kept = new Map<string, { edits: HarnessEdits; readAt: number }>();

/**
 * The user's edits of an agent, from the Agents app. It never throws: when
 * the Agents app does not answer in time, it returns the edits that it read
 * last, or none. Without `AGENTS_APP_URL` it returns none at once.
 */
export async function readHarnessEdits(agentId: string): Promise<HarnessEdits> {
  const { AGENTS_APP_URL: url, AGENTS_READ_SECRET: secret } = process.env;
  if (!url || !secret) return NO_EDITS;
  const last = kept.get(agentId);
  if (last && Date.now() - last.readAt < KEEP_MS) return last.edits;
  let edits = last?.edits ?? NO_EDITS;
  try {
    const response = await fetch(
      new URL(`/api/edits/${encodeURIComponent(agentId)}`, url),
      {
        headers: { Authorization: `Bearer ${secret}` },
        cache: "no-store",
        signal: AbortSignal.timeout(LIMIT_MS),
      },
    );
    if (!response.ok) throw new Error(`status ${String(response.status)}`);
    ({ edits } = harnessEditsAnswer.parse(await response.json()));
  } catch (error) {
    console.error(
      `The edits of the agent ${agentId} could not be read:`,
      error instanceof Error ? error.message : error,
    );
  }
  kept.set(agentId, { edits, readAt: Date.now() });
  return edits;
}
