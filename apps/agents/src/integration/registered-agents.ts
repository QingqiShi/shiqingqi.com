import type { AgentDefinition } from "@tuja/agent-harness/agent-definition";
import type { AgentHarness } from "@tuja/agent-harness/types";
import { and, asc, count, desc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import type {
  ProjectChangeScope,
  ProjectScope,
} from "#src/projects/in-project.ts";
import { currentValues } from "#src/values/current-values.ts";
import { saveValues } from "#src/values/save-values.ts";
import { choicesOf } from "./choices-of.ts";
import { harnessOfDefinition } from "./harness-of-definition.ts";
import { registeredAgents as table } from "./registered-agents-schema.ts";

const MAX_AGENTS = 50;
/** With the deleted ones, whose definitions also take up space. */
const MAX_AGENTS_EVER = 200;

function isAgent({ projectId }: ProjectScope, id: string) {
  return and(eq(table.projectId, projectId), eq(table.agentId, id));
}

async function hasRoomFor(
  { tx, projectId }: ProjectScope,
  { isNew }: { isNew: boolean },
) {
  const [{ live, ever }] = await tx
    .select({
      live: sql<number>`count(*) filter (where ${table.deletedAt} is null)::int`,
      ever: count(),
    })
    .from(table)
    .where(eq(table.projectId, projectId));
  return live < MAX_AGENTS && (!isNew || ever < MAX_AGENTS_EVER);
}

async function list({ tx, projectId }: ProjectScope): Promise<AgentHarness[]> {
  const rows = await tx
    .select({ harness: table.harness })
    .from(table)
    .where(and(eq(table.projectId, projectId), isNull(table.deletedAt)))
    .orderBy(asc(table.createdAt), asc(table.agentId));
  return rows.map(({ harness }) => harness);
}

/** The agents that an app registered. */
async function listOfApp({ tx, projectId }: ProjectScope, app: string) {
  const rows = await tx
    .select({ harness: table.harness })
    .from(table)
    .where(
      and(
        eq(table.projectId, projectId),
        eq(table.app, app),
        isNull(table.deletedAt),
      ),
    )
    .orderBy(asc(table.createdAt), asc(table.agentId));
  return rows.map(({ harness }) => harness);
}

/** The agents that the user can restore, the newest deletion first. */
function listDeleted({ tx, projectId }: ProjectScope) {
  return tx
    .select({
      harness: table.harness,
      app: table.app,
      deletedAt: table.deletedAt,
    })
    .from(table)
    .where(and(eq(table.projectId, projectId), isNotNull(table.deletedAt)))
    .orderBy(desc(table.deletedAt));
}

/** An agent that the app registered. An agent of another app is not found. */
async function find(
  scope: ProjectScope,
  app: string,
  id: string,
): Promise<AgentHarness | undefined> {
  const rows = await scope.tx
    .select({ harness: table.harness })
    .from(table)
    .where(
      and(isAgent(scope, id), eq(table.app, app), isNull(table.deletedAt)),
    );
  return rows.at(0)?.harness;
}

/**
 * Registers an agent, or replaces its parts. A value that the project has
 * already stays, because the user may have edited it: the words in the
 * definition apply only to parts that are new. A choice that the app no longer
 * offers goes back to the default. An agent that was deleted comes back with
 * its words. An app cannot take over the agent of another app.
 */
async function register(
  scope: ProjectChangeScope,
  app: string,
  id: string,
  definition: AgentDefinition,
): Promise<"registered" | "other_app" | "too_many_agents" | "project_full"> {
  const { tx, projectId } = scope;
  const rows = await tx
    .select({ app: table.app, deletedAt: table.deletedAt })
    .from(table)
    .where(isAgent(scope, id));
  const registered = rows.at(0);
  if (registered && registered.app !== app) return "other_app";
  if (
    registered?.deletedAt !== null &&
    !(await hasRoomFor(scope, { isNew: !registered }))
  ) {
    return "too_many_agents";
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
    .values({ projectId, agentId: id, app, harness })
    .onConflictDoUpdate({
      target: [table.projectId, table.agentId],
      set: { harness, updatedAt: new Date(), deletedAt: null },
    });
  return "registered";
}

/** Hides an agent from its app and from the console. Its words and their history stay. False when the project has no such agent. */
async function remove(scope: ProjectChangeScope, id: string): Promise<boolean> {
  const removed = await scope.tx
    .update(table)
    .set({ deletedAt: new Date() })
    .where(and(isAgent(scope, id), isNull(table.deletedAt)))
    .returning({ id: table.agentId });
  return removed.length > 0;
}

/** Brings a deleted agent back, with the words and the history that it had. */
async function restore(scope: ProjectChangeScope, id: string) {
  if (!(await hasRoomFor(scope, { isNew: false }))) return "too_many_agents";
  await scope.tx
    .update(table)
    .set({ deletedAt: null })
    .where(isAgent(scope, id));
  return "restored";
}

export const registeredAgents = {
  list,
  listOfApp,
  listDeleted,
  find,
  register,
  remove,
  restore,
};
