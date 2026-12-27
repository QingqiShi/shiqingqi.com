import seeded from "./_generated/seeded-values.json" with { type: "json" };
import type { HarnessValues } from "./types.ts";

const SEEDED: Readonly<Record<string, HarnessValues>> = seeded;

/** The values of an agent as the migrations of the Agents app leave an empty database. `codegen` makes them from those migrations. */
export function seededValues(agentId: string): HarnessValues {
  if (!Object.hasOwn(SEEDED, agentId)) {
    throw new Error(`No migration gives the agent ${agentId} its values.`);
  }
  return SEEDED[agentId];
}
