import type { AgentDefinition } from "@tuja/agent-harness/agent-definition";
import type { AgentHarness } from "@tuja/agent-harness/types";
import { and, asc, count, eq } from "drizzle-orm";
import type {
  ProjectChangeScope,
  ProjectScope,
} from "#src/projects/in-project.ts";
import { currentValues } from "#src/values/current-values.ts";
import { saveValues } from "#src/values/save-values.ts";
import { harnessValues } from "#src/values/values-schema.ts";
import { choicesOf } from "./choices-of.ts";
import { harnessOfDefinition } from "./harness-of-definition.ts";
import { registeredAgents as table } from "./registered-agents-schema.ts";

const MAX_AGENTS = 50;

function isAgent({ projectId }: ProjectScope, id: string) {
  return and(eq(table.projectId, projectId), eq(table.agentId, id));
}

async function list({ tx, projectId }: ProjectScope): Promise<AgentHarness[]> {
  const rows = await tx
    .select({ harness: table.harness })
    .from(table)
    .where(eq(table.projectId, projectId))
    .orderBy(asc(table.createdAt), asc(table.agentId));
  return rows.map(({ harness }) => harness);
}

async function find(
  scope: ProjectScope,
  id: string,
): Promise<AgentHarness | undefined> {
  const rows = await scope.tx
    .select({ harness: table.harness })
    .from(table)
    .where(isAgent(scope, id));
  return rows.at(0)?.harness;
}

/**
 * Registers an agent, or replaces its parts. A value that the project has
 * already stays, because the user may have edited it: the words in the
 * definition apply only to parts that are new. A choice that the app no longer
 * offers goes back to the default.
 */
async function register(
  scope: ProjectChangeScope,
  id: string,
  definition: AgentDefinition,
): Promise<"registered" | "too_many_agents" | "project_full"> {
  const { tx, projectId } = scope;
  if (!(await find(scope, id))) {
    const [{ total }] = await tx
      .select({ total: count() })
      .from(table)
      .where(eq(table.projectId, projectId));
    if (total >= MAX_AGENTS) return "too_many_agents";
  }
  const { harness, initialValues } = harnessOfDefinition(id, definition);
  const choices = choicesOf(harness);
  const current = await currentValues(scope, id);
  const saved = await saveValues(
    scope,
    id,
    Object.entries(initialValues)
      .filter(
        ([key]) =>
          !Object.hasOwn(current, key) ||
          choices.some(
            (choice) =>
              choice.key === key && !choice.options.includes(current[key]),
          ),
      )
      .map(([key, value]) => ({ key, value })),
  );
  if (saved === "project_full") return saved;
  await tx
    .insert(table)
    .values({ projectId, agentId: id, harness })
    .onConflictDoUpdate({
      target: [table.projectId, table.agentId],
      set: { harness, updatedAt: new Date() },
    });
  return "registered";
}

/** Deletes an agent with every version of its words. False when the project has no such agent. */
async function remove(scope: ProjectChangeScope, id: string): Promise<boolean> {
  // The words go first: row-level security deletes only those of an agent
  // that is still registered.
  await scope.tx
    .delete(harnessValues)
    .where(
      and(
        eq(harnessValues.projectId, scope.projectId),
        eq(harnessValues.agentId, id),
      ),
    );
  const removed = await scope.tx
    .delete(table)
    .where(isAgent(scope, id))
    .returning({ id: table.agentId });
  return removed.length > 0;
}

export const registeredAgents = { list, find, register, remove };
