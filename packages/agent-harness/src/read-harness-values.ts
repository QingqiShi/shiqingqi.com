import { harnessValuesAnswer } from "./harness-values-answer.ts";
import { seededValues } from "./seeded-values.ts";
import type { HarnessValues } from "./types.ts";

const KEEP_MS = 30_000;
/** Long enough for an Agents app and a database that both have to wake up. */
const LIMIT_MS = 8_000;

const kept = new Map<string, { values: HarnessValues; readAt: number }>();

async function fetchValues(
  agentId: string,
  url: string,
  secret = "",
): Promise<HarnessValues> {
  const response = await fetch(
    new URL(`/api/values/${encodeURIComponent(agentId)}`, url),
    {
      headers: { Authorization: `Bearer ${secret}` },
      cache: "no-store",
      signal: AbortSignal.timeout(LIMIT_MS),
    },
  );
  if (!response.ok) throw new Error(`status ${String(response.status)}`);
  return harnessValuesAnswer.parse(await response.json()).values;
}

/**
 * The values of an agent, from the Agents app. When the Agents app does not
 * answer in time twice, it returns the values that it read last, and throws when
 * there are none: the seeded values could turn on a tool that the user turned
 * off. A key that the Agents app does not have yet, because its deployment is
 * later than this app's, takes its seeded value.
 *
 * Without `AGENTS_APP_URL`, as in local development, tests and previews, it
 * returns the seeded values.
 */
export async function readHarnessValues(
  agentId: string,
): Promise<HarnessValues> {
  const { AGENTS_APP_URL: url, AGENTS_READ_SECRET: secret } = process.env;
  const seeded = seededValues(agentId);
  if (!url) return seeded;
  const last = kept.get(agentId);
  if (last && Date.now() - last.readAt < KEEP_MS) return last.values;
  try {
    const read = () => fetchValues(agentId, url, secret);
    const values = { ...seeded, ...(await read().catch(read)) };
    kept.set(agentId, { values, readAt: Date.now() });
    return values;
  } catch (error) {
    const message = `The values of the agent ${agentId} could not be read from the Agents app: ${error instanceof Error ? error.message : String(error)}`;
    if (!last) throw new Error(message, { cause: error });
    console.error(message);
    kept.set(agentId, { values: last.values, readAt: Date.now() });
    return last.values;
  }
}
