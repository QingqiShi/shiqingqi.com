import { randomUUID } from "node:crypto";
import { agentDefinition } from "@tuja/agent-harness/agent-definition";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { apiKeyStore } from "#src/api-keys/api-key-store.ts";
import { apiKeys } from "#src/api-keys/api-keys-schema.ts";
import { users } from "#src/db/auth-schema.ts";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { registeredAgents as agentsTable } from "#src/integration/registered-agents-schema.ts";
import { registeredAgents } from "#src/integration/registered-agents.ts";
import { changeProject } from "#src/projects/in-project.ts";
import { projects } from "#src/projects/projects-schema.ts";
import { harnessValues } from "#src/values/values-schema.ts";
import { agentsAuthConfig, deleteUser } from "./make-agents-auth.ts";

let db: TestDb;

beforeEach(async () => {
  db = await createTestDb();
});

afterEach(async () => {
  await db.close();
});

async function signUp(email: string) {
  const userId = randomUUID();
  await agentsAuthConfig.createUser(db, { userId, email, now: new Date() });
  const [{ projectId }] = await db
    .select({ projectId: users.projectId })
    .from(users)
    .where(eq(users.id, userId));
  return { userId, projectId };
}

it("gives each new user a project of their own", async () => {
  const ana = await signUp("ana@example.com");
  const ben = await signUp("ben@example.com");

  expect(ana.projectId).not.toBe(ben.projectId);
});

describe("a deleted account", () => {
  it("takes its project, agents, texts and keys with it", async () => {
    const { userId, projectId } = await signUp("ana@example.com");
    await changeProject(db, projectId, (scope) =>
      registeredAgents.register(
        scope,
        "My shop",
        "support",
        agentDefinition.parse({
          name: "Support",
          model: { options: ["small"], default: "small" },
          prompt: [{ id: "role", title: "Role", text: "You help." }],
        }),
      ),
    );

    await changeProject(db, projectId, (scope) =>
      apiKeyStore.create(scope, "My shop"),
    );

    await deleteUser(db, userId);

    expect(
      await db.select().from(projects).where(eq(projects.id, projectId)),
    ).toEqual([]);
    expect(await db.select().from(agentsTable)).toEqual([]);
    expect(await db.select().from(apiKeys)).toEqual([]);
    expect(
      await db
        .select()
        .from(harnessValues)
        .where(eq(harnessValues.projectId, projectId)),
    ).toEqual([]);
  });
});
