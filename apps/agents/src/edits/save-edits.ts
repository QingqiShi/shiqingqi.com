import { runTransaction } from "@tuja/server-db/run-transaction";
import type { AgentsDb } from "#src/db/types.ts";
import { currentEdits } from "./current-edits.ts";
import { harnessEdits } from "./edits-schema.ts";

export interface EditChange {
  key: string;
  /** Null goes back to the text in the code. */
  value: string | null;
}

/** Saves the changes that differ from the edits that apply now, all of them or none. */
export async function saveEdits(
  db: AgentsDb,
  agentId: string,
  changes: readonly EditChange[],
): Promise<void> {
  await runTransaction(db, async (tx) => {
    const current = new Map(Object.entries(await currentEdits(tx, agentId)));
    const changed = changes.filter(({ key, value }) => {
      if ((current.get(key) ?? null) === value) return false;
      if (value === null) current.delete(key);
      else current.set(key, value);
      return true;
    });
    if (changed.length === 0) return;
    await tx
      .insert(harnessEdits)
      .values(changed.map(({ key, value }) => ({ agentId, key, value })));
  });
}
