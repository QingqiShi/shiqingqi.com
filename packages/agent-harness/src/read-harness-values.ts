import { AGENTS_URL } from "./agents-url.ts";
import { defaultValues } from "./default-values.ts";
import { harnessValuesAnswer } from "./harness-values-answer.ts";
import type { HarnessValues } from "./types.ts";

const KEEP_MS = 30_000;
/** Long enough for an Agents app and a database that both have to wake up. */
const LIMIT_MS = 8_000;

const kept = new Map<string, { values: HarnessValues; readAt: number }>();

interface Source {
  /** The URL that the id of an agent goes behind. */
  agents: URL;
  key: string;
}

/**
 * Where to read the values, the first choice first. It is empty for an app
 * that is not connected to the Agents app.
 */
function sourcesNow(): Source[] {
  const {
    AGENTS_API_KEY: key,
    AGENTS_APP_URL: url,
    AGENTS_READ_SECRET: secret = "",
  } = process.env;
  const sources: Source[] = [];
  if (key) {
    sources.push({
      agents: new URL("/api/v1/agents/", url || AGENTS_URL),
      key,
    });
  }
  // The route that these apps used before the public API. It is the second
  // choice, so that they still run after a rollback of the Agents app to a
  // version whose public API gives no values.
  if (url && (secret || !key)) {
    sources.push({ agents: new URL("/api/values/", url), key: secret });
  }
  return sources;
}

async function fetchValues(
  agentId: string,
  { agents, key }: Source,
): Promise<HarnessValues> {
  const response = await fetch(new URL(encodeURIComponent(agentId), agents), {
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
  const sources = sourcesNow();
  const defaults = defaultValues(agentId);
  if (sources.length === 0) return defaults;
  const last = kept.get(agentId);
  if (last && Date.now() - last.readAt < KEEP_MS) return last.values;
  try {
    const [first, second = first] = sources;
    const values = {
      ...defaults,
      ...(await fetchValues(agentId, first).catch((error: unknown) => {
        if (second !== first) {
          console.error(
            `The public API gave no values for the agent ${agentId}, so the older route is used: ${String(error)}`,
          );
        }
        return fetchValues(agentId, second);
      })),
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
