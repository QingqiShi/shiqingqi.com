import type { ProjectScope } from "#src/projects/in-project.ts";
import { currentValues } from "./current-values.ts";
import { harnessValues } from "./values-schema.ts";

export interface ValueChange {
  key: string;
  value: string;
}

/** Saves the changes that differ from the values that apply now, all of them or none. */
export async function saveValues(
  scope: ProjectScope,
  agentId: string,
  changes: readonly ValueChange[],
): Promise<void> {
  const current = new Map(Object.entries(await currentValues(scope, agentId)));
  const changed = changes.filter(({ key, value }) => {
    if (current.get(key) === value) return false;
    current.set(key, value);
    return true;
  });
  if (changed.length === 0) return;
  const { tx, projectId } = scope;
  await tx
    .insert(harnessValues)
    .values(
      changed.map(({ key, value }) => ({ projectId, agentId, key, value })),
    );
}
