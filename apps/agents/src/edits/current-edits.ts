import type { HarnessEdits } from "@tuja/agent-harness/types";
import { desc, eq } from "drizzle-orm";
import type { AgentsDb } from "#src/db/types.ts";
import { harnessEdits } from "./edits-schema.ts";

/** The user's edits of one agent that apply now. */
export async function currentEdits(
  db: AgentsDb,
  agentId: string,
): Promise<HarnessEdits> {
  const rows = await db
    .selectDistinctOn([harnessEdits.key], {
      key: harnessEdits.key,
      value: harnessEdits.value,
    })
    .from(harnessEdits)
    .where(eq(harnessEdits.agentId, agentId))
    .orderBy(harnessEdits.key, desc(harnessEdits.id));
  return Object.fromEntries(
    rows.flatMap(({ key, value }) => (value === null ? [] : [[key, value]])),
  );
}
