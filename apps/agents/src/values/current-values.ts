import type { HarnessValues } from "@tuja/agent-harness/types";
import { and, desc, eq } from "drizzle-orm";
import type { ProjectScope } from "#src/projects/in-project.ts";
import { harnessValues } from "./values-schema.ts";

/** The values of one agent that apply now. */
export async function currentValues(
  { tx, projectId }: ProjectScope,
  agentId: string,
): Promise<HarnessValues> {
  const rows = await tx
    .selectDistinctOn([harnessValues.key], {
      key: harnessValues.key,
      value: harnessValues.value,
    })
    .from(harnessValues)
    .where(
      and(
        eq(harnessValues.projectId, projectId),
        eq(harnessValues.agentId, agentId),
      ),
    )
    .orderBy(harnessValues.key, desc(harnessValues.id));
  return Object.fromEntries(rows.map(({ key, value }) => [key, value]));
}
