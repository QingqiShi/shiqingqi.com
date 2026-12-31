import { randomUUID } from "node:crypto";
import { agentDefinition } from "@tuja/agent-harness/agent-definition";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiKeyStore } from "#src/api-keys/api-key-store.ts";
import { apiKeys } from "#src/api-keys/api-keys-schema.ts";
import { users } from "#src/db/auth-schema.ts";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { registeredAgents as agentsTable } from "#src/integration/registered-agents-schema.ts";
import { registeredAgents } from "#src/integration/registered-agents.ts";
import { FIRST_PARTY_PROJECT_ID } from "#src/projects/first-party-project-id.ts";
import { changeProject, inProject } from "#src/projects/in-project.ts";
import { projects } from "#src/projects/projects-schema.ts";
import { currentValues } from "#src/values/current-values.ts";
import { harnessValues } from "#src/values/values-schema.ts";
import { agentsAuthConfig, deleteUser } from "./make-agents-auth.ts";

const OWNER = "owner@example.com";

let db: TestDb;

beforeEach(async () => {
  vi.stubEnv("AGENTS_OWNER_EMAIL", OWNER);
  db = await createTestDb();
});

afterEach(async () => {
  vi.unstubAllEnvs();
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

describe("a new user", () => {
  it("gets the agents of this repository only with the owner's address", async () => {
    const owner = await signUp(OWNER);
    const ana = await signUp("ana@example.com");
    const ben = await signUp("ben@example.com");

    expect(owner.projectId).toBe(FIRST_PARTY_PROJECT_ID);
    expect(new Set([owner.projectId, ana.projectId, ben.projectId]).size).toBe(
      3,
    );
  });

  it("gets a project of their own when no owner is set", async () => {
    vi.stubEnv("AGENTS_OWNER_EMAIL", "");

    expect((await signUp(OWNER)).projectId).not.toBe(FIRST_PARTY_PROJECT_ID);
  });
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

  it("leaves the agents of this repository, because other apps run on them", async () => {
    const { userId, projectId } = await signUp(OWNER);

    await deleteUser(db, userId);

    expect(
      await inProject(db, projectId, (scope) =>
        currentValues(scope, "fund-pm"),
      ),
    ).not.toEqual({});
  });
});
