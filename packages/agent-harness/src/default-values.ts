import defaults from "./_generated/default-values.json" with { type: "json" };
import type { HarnessValues } from "./types.ts";

const DEFAULTS: Readonly<Record<string, HarnessValues>> = defaults;

/** The values that an agent starts with. `codegen` makes them from the files in the `agents` folder of the agent's app. */
export function defaultValues(agentId: string): HarnessValues {
  if (!Object.hasOwn(DEFAULTS, agentId)) {
    throw new Error(`No app has default values for the agent ${agentId}.`);
  }
  return DEFAULTS[agentId];
}
