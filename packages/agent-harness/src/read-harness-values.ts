import { AGENTS_URL } from "./agents-url.ts";
import { defaultValues } from "./default-values.ts";
import { harnessValuesAnswer } from "./harness-values-answer.ts";
import type { HarnessValues } from "./types.ts";

const KEEP_MS = 30_000;
/** Long enough for an Agents app and a database that both have to wake up. */
const LIMIT_MS = 8_000;

const kept = new Map<string, { values: HarnessValues; readAt: number }>();

async function fetchValues(
  agentId: string,
  key: string,
): Promise<HarnessValues> {
  const url = new URL(
    `/api/v1/agents/${encodeURIComponent(agentId)}`,
    process.env.AGENTS_APP_URL || AGENTS_URL,
  );
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${key}` },
    cache: "no-store",
    signal: AbortSignal.timeout(LIMIT_MS),
  });
  if (!response.ok) throw new Error(`status ${String(response.status)}`);
  return harnessValuesAnswer.parse(await response.json()).values;
}

/**
 * The values of an agent, from the Agents app. When the Agents app does not
 * answer in time twice, it returns the values that it read last, and throws when
 * there are none: the default values could turn on a tool that the user turned
 * off. A key that the Agents app does not have yet, because its deployment is
 * later than this app's, takes its default value.
 *
 * Without `AGENTS_API_KEY`, as in local development, tests and previews, it
 * returns the default values.
 */
export async function readHarnessValues(
  agentId: string,
): Promise<HarnessValues> {
  const key = process.env.AGENTS_API_KEY;
  const defaults = defaultValues(agentId);
  if (!key) return defaults;
  const last = kept.get(agentId);
  if (last && Date.now() - last.readAt < KEEP_MS) return last.values;
  try {
    const values = {
      ...defaults,
      ...(await fetchValues(agentId, key).catch(() =>
        fetchValues(agentId, key),
      )),
    };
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
