import { and, desc, eq } from "drizzle-orm";
import type { AgentsDb } from "#src/db/types.ts";
import { harnessValues } from "./values-schema.ts";

export interface ValueVersion {
  id: number;
  value: string;
  createdAt: Date;
}

/** Every version of one text, the newest first. */
export function valueHistory(
  db: AgentsDb,
  agentId: string,
  key: string,
): Promise<ValueVersion[]> {
  return db
    .select({
      id: harnessValues.id,
      value: harnessValues.value,
      createdAt: harnessValues.createdAt,
    })
    .from(harnessValues)
    .where(and(eq(harnessValues.agentId, agentId), eq(harnessValues.key, key)))
    .orderBy(desc(harnessValues.id));
}
