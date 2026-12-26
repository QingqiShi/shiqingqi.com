import { and, desc, eq } from "drizzle-orm";
import type { AgentsDb } from "#src/db/types.ts";
import { harnessEdits } from "./edits-schema.ts";

export interface EditVersion {
  id: number;
  /** Null when the user went back to the text in the code. */
  value: string | null;
  createdAt: Date;
}

/** Every version of one text that the user saved, the newest first. */
export function editHistory(
  db: AgentsDb,
  agentId: string,
  key: string,
): Promise<EditVersion[]> {
  return db
    .select({
      id: harnessEdits.id,
      value: harnessEdits.value,
      createdAt: harnessEdits.createdAt,
    })
    .from(harnessEdits)
    .where(and(eq(harnessEdits.agentId, agentId), eq(harnessEdits.key, key)))
    .orderBy(desc(harnessEdits.id));
}
