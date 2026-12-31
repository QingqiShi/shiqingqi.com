import path from "node:path";
import { setTimeout as pause } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { AGENTS_URL } from "../src/agents-url.ts";
import { defaultValues } from "../src/default-values.ts";
import { definitionOf } from "../src/definition-of.ts";
import type { AgentHarness } from "../src/types.ts";

/**
 * Registers the agents of the app in whose folder it runs, from its
 * `src/harnesses.ts`, as any other app does with the public API. The
 * production build of the app runs it, so that a part that is new in the code
 * is in the Agents app before the code runs.
 */
const { AGENTS_API_KEY: key, AGENTS_APP_URL } = process.env;
const url = AGENTS_APP_URL || AGENTS_URL;
const ATTEMPTS = 5;

interface HarnessModule {
  harnesses: () => AgentHarness[];
}

function isHarnessModule(value: unknown): value is HarnessModule {
  return (
    typeof value === "object" &&
    value !== null &&
    "harnesses" in value &&
    typeof value.harnesses === "function"
  );
}

async function register(agent: AgentHarness): Promise<void> {
  for (let attempt = 1; ; attempt += 1) {
    const answer = await fetch(
      new URL(`/api/v1/agents/${encodeURIComponent(agent.id)}`, url),
      {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${key ?? ""}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(definitionOf(agent, defaultValues(agent.id))),
        signal: AbortSignal.timeout(20_000),
      },
    ).then(
      async (response) => ({
        ok: response.ok,
        canRetry: response.status >= 500,
        text: `${String(response.status)} ${await response.text()}`,
      }),
      (error: unknown) => ({ ok: false, canRetry: true, text: String(error) }),
    );
    if (answer.ok) {
      console.log(`Registered the agent ${agent.id}.`);
      return;
    }
    if (!answer.canRetry || attempt === ATTEMPTS) {
      throw new Error(
        `The agent ${agent.id} was not registered: ${answer.text}`,
      );
    }
    await pause(attempt * 3_000);
  }
}

if (key) {
  const file = path.resolve("src/harnesses.ts");
  const loaded: unknown = await import(pathToFileURL(file).href);
  if (!isHarnessModule(loaded)) {
    throw new Error(`${file} does not export harnesses().`);
  }
  for (const agent of loaded.harnesses()) await register(agent);
} else if (process.env.VERCEL_ENV === "production") {
  // Without the key, the app would run its agents on the default words and not
  // on what the user wrote.
  throw new Error("AGENTS_API_KEY is not set in production.");
} else {
  console.log("AGENTS_API_KEY is not set, so no agent was registered.");
}
process.exit(0);
