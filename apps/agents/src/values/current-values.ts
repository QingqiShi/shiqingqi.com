import type { HarnessValues } from "@tuja/agent-harness/types";
import { desc, eq } from "drizzle-orm";
import type { AgentsDb } from "#src/db/types.ts";
import { harnessValues } from "./values-schema.ts";

/** The values of one agent that apply now. */
export async function currentValues(
  db: AgentsDb,
  agentId: string,
): Promise<HarnessValues> {
  const rows = await db
    .selectDistinctOn([harnessValues.key], {
      key: harnessValues.key,
      value: harnessValues.value,
    })
    .from(harnessValues)
    .where(eq(harnessValues.agentId, agentId))
    .orderBy(harnessValues.key, desc(harnessValues.id));
  return Object.fromEntries(rows.map(({ key, value }) => [key, value]));
}
