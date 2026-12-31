import { randomUUID } from "node:crypto";
import { agentDefinition } from "@tuja/agent-harness/agent-definition";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { apiKeyStore } from "#src/api-keys/api-key-store.ts";
import { users } from "#src/db/auth-schema.ts";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { registeredAgents } from "#src/integration/registered-agents.ts";
import { changeProject, inProject } from "#src/projects/in-project.ts";
import { agentsAuthStore } from "./agents-auth-store.ts";
import { agentsAuthConfig, deleteUser } from "./make-agents-auth.ts";
import { resolveSession } from "./resolve-session.ts";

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
  it("lets no session or key in, and comes back with its agents once its user recovers it by email", async () => {
    const now = new Date();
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
    const key = await changeProject(db, projectId, (scope) =>
      apiKeyStore.create(scope, "My shop"),
    );
    if (key === null) throw new Error("No key was made.");
    const session = await agentsAuthStore.createSession(db, {
      userId,
      now,
      maxAgeSeconds: 1000,
      userAgent: "test",
    });
    expect(await resolveSession(db, session)).toMatchObject({ projectId });

    await deleteUser(db, userId);

    expect(await resolveSession(db, session)).toBeNull();
    expect(await apiKeyStore.accessOf(db, key, now)).toBeNull();

    expect(await agentsAuthConfig.findRecoveryUser(db, "ana@example.com")).toBe(
      userId,
    );
    await agentsAuthConfig.afterRecovery(db, userId);

    expect(await apiKeyStore.accessOf(db, key, now)).toEqual({
      projectId,
      app: "My shop",
    });
    expect(await inProject(db, projectId, registeredAgents.list)).toHaveLength(
      1,
    );
  });
});
