import { and, desc, eq } from "drizzle-orm";
import type { ProjectScope } from "#src/projects/in-project.ts";
import { harnessValues } from "./values-schema.ts";

export interface ValueVersion {
  id: number;
  value: string;
  createdAt: Date;
}

/** Every version of one text, the newest first. */
export function valueHistory(
  { tx, projectId }: ProjectScope,
  agentId: string,
  key: string,
): Promise<ValueVersion[]> {
  return tx
    .select({
      id: harnessValues.id,
      value: harnessValues.value,
      createdAt: harnessValues.createdAt,
    })
    .from(harnessValues)
    .where(
      and(
        eq(harnessValues.projectId, projectId),
        eq(harnessValues.agentId, agentId),
        eq(harnessValues.key, key),
      ),
    )
    .orderBy(desc(harnessValues.id));
}
