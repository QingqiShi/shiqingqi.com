import { eq, sql } from "drizzle-orm";
import { FIRST_PARTY_PROJECT_ID } from "#src/projects/first-party-project-id.ts";
import type {
  ProjectChangeScope,
  ProjectScope,
} from "#src/projects/in-project.ts";
import { currentValues } from "./current-values.ts";
import { harnessValues } from "./values-schema.ts";

export interface ValueChange {
  key: string;
  value: string;
}

/** How many bytes the values of a project and their history can hold. */
const MAX_BYTES = 20_000_000;

async function hasRoom({ tx, projectId }: ProjectScope, bytes: number) {
  if (projectId === FIRST_PARTY_PROJECT_ID) return true;
  const [{ used }] = await tx
    .select({
      used: sql<string>`coalesce(sum(octet_length(${harnessValues.value})), 0)`,
    })
    .from(harnessValues)
    .where(eq(harnessValues.projectId, projectId));
  return Number(used) + bytes <= MAX_BYTES;
}

/** Saves the changes that differ from the values that apply now, all of them or none. */
export async function saveValues(
  scope: ProjectChangeScope,
  agentId: string,
  changes: readonly ValueChange[],
): Promise<"saved" | "project_full"> {
  const current = new Map(Object.entries(await currentValues(scope, agentId)));
  const changed = changes.filter(({ key, value }) => {
    if (current.get(key) === value) return false;
    current.set(key, value);
    return true;
  });
  if (changed.length === 0) return "saved";
  const bytes = changed.reduce(
    (sum, { value }) => sum + Buffer.byteLength(value),
    0,
  );
  if (!(await hasRoom(scope, bytes))) return "project_full";
  const { tx, projectId } = scope;
  await tx
    .insert(harnessValues)
    .values(
      changed.map(({ key, value }) => ({ projectId, agentId, key, value })),
    );
  return "saved";
}
