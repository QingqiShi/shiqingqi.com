import { runTransaction } from "@tuja/server-db/run-transaction";
import type { AgentsDb } from "#src/db/types.ts";
import { currentValues } from "./current-values.ts";
import { harnessValues } from "./values-schema.ts";

export interface ValueChange {
  key: string;
  value: string;
}

/** Saves the changes that differ from the values that apply now, all of them or none. */
export async function saveValues(
  db: AgentsDb,
  agentId: string,
  changes: readonly ValueChange[],
): Promise<void> {
  await runTransaction(db, async (tx) => {
    const current = new Map(Object.entries(await currentValues(tx, agentId)));
    const changed = changes.filter(({ key, value }) => {
      if (current.get(key) === value) return false;
      current.set(key, value);
      return true;
    });
    if (changed.length === 0) return;
    await tx
      .insert(harnessValues)
      .values(changed.map(({ key, value }) => ({ agentId, key, value })));
  });
}
